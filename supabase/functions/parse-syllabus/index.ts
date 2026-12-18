import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { AI_QUOTA_HEADERS, takeAiQuota } from '../_shared/aiQuota.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': AI_QUOTA_HEADERS,
};

const MODELS: Array<{ id: string; thinkingLevel?: 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' }> = [
  // gemini-3.1-flash-lite with LOW thinking is fast (~2-4s) and accurate on nested weight trees.
  { id: 'gemini-3.1-flash-lite', thinkingLevel: 'LOW' },
  { id: 'gemini-3.5-flash-lite', thinkingLevel: 'LOW' },
  { id: 'gemini-3.6-flash', thinkingLevel: 'MINIMAL' },
  { id: 'gemini-3.5-flash', thinkingLevel: 'MINIMAL' },
  { id: 'gemini-flash-latest' },
];

const MODEL_TIMEOUT_MS = 18_000;

const RETRYABLE_STATUS = new Set([404, 429, 500, 502, 503, 504, 529]);

function extractResponseText(data: any): string {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  const textPart = parts.find((p: any) => typeof p?.text === 'string' && !p?.thought) || parts[0];
  return typeof textPart?.text === 'string' ? textPart.text : '';
}

async function callGeminiWithFallback(apiKey: string, parts: any[], generationConfig: Record<string, any>) {
  let lastError = 'Gemini API request failed.';

  for (const model of MODELS) {
    const config: Record<string, any> = {
      ...generationConfig,
      ...(model.thinkingLevel ? { thinkingConfig: { thinkingLevel: model.thinkingLevel } } : {}),
    };

    let response: Response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: config,
          }),
        }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[parse-syllabus] ${model.id} timed out / network error:`, msg);
      lastError = `Timed out waiting for ${model.id}`;
      continue;
    }

    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      const text = extractResponseText(data);
      if (text) return { text, model: model.id };
      lastError = `Empty response from ${model.id}`;
      continue;
    }

    const msg = data?.error?.message || JSON.stringify(data);
    console.error(`[parse-syllabus] ${model.id} failed (${response.status}):`, msg);
    lastError = msg;

    const isConfigOrDeprecation =
      response.status === 400 && /thinking|no longer available|not found|deprecated/i.test(msg);
    if (!RETRYABLE_STATUS.has(response.status) && !isConfigOrDeprecation) {
      break;
    }
  }

  throw new Error(lastError);
}

function toPositiveNumber(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : fallback;
}

/**
 * Normalizes AI output into FinScholar's exact ledger tree:
 *   Period { name, weight, components: [ { name, weight, items: [ { name, weight, score: "", max, subItems: [] } ] } ] }
 * Because scores only live on `items` (never directly on components), any leaf
 * component without enumerated items gets one ready-to-score item matching its name.
 */
function normalizePeriods(raw: any[]): any[] {
  return raw
    .filter((p) => p && typeof p === 'object' && String(p.name || '').trim())
    .map((p) => {
      const rawComps = Array.isArray(p.components) ? p.components : [];
      const components = rawComps
        .filter((c: any) => c && typeof c === 'object' && String(c.name || '').trim())
        .map((c: any) => {
          const compName = String(c.name).trim();
          const compMax = toPositiveNumber(c.max, 100);
          const rawItems = Array.isArray(c.items)
            ? c.items.filter((it: any) => it && typeof it === 'object' && String(it.name || '').trim())
            : [];

          const items = rawItems.length > 0
            ? rawItems.map((it: any) => ({
                name: String(it.name).trim(),
                weight: it.weight === '' || it.weight === null || it.weight === undefined
                  ? ''
                  : toPositiveNumber(it.weight, 0) || '',
                score: '',
                max: toPositiveNumber(it.max, compMax),
                subItems: [],
              }))
            : [{
                name: compName,
                weight: 100,
                score: '',
                max: compMax,
                subItems: [],
              }];

          return {
            name: compName,
            weight: toPositiveNumber(c.weight, 0),
            items,
          };
        });

      return {
        name: String(p.name).trim(),
        weight: toPositiveNumber(p.weight, 100),
        components,
      };
    })
    .filter((p) => p.components.length > 0);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Per-caller daily limit; the shared Gemini free tier is ~500 requests/day.
  const quota = await takeAiQuota(req, 'parse-syllabus', corsHeaders);
  if (!quota.ok) return quota.response;

  try {
    const { textPrompt, base64Data, csvData } = await req.json();
    const cleanedText = typeof textPrompt === 'string' ? textPrompt.trim() : '';
    const cleanedCsv = typeof csvData === 'string' ? csvData.trim() : '';

    if (!base64Data && !cleanedText && !cleanedCsv) {
      throw new Error('Please provide syllabus text or upload a syllabus image.');
    }

    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not set in the Edge Function secrets.');
    }

    const prompt = `You are an expert academic grading-system parser for a global student grade tracker.
Extract the course's weighted grading structure from the provided syllabus text and/or image.

RULES:
1. TOP-LEVEL PERIODS:
   - If the course has explicit grading periods (e.g., "Prelim 30%, Midterm 30%, Finals 40%" or "Midterm 40% + Finals 60%"), create one period per grading period so period weights sum to 100.
   - If the course has NO grading periods (common in US, Indian, UK, or global syllabi, e.g. "Homework 20%, Labs 20%, Midterm Exam 25%, Final Exam 35%"), create a SINGLE period named "Course Grade" with weight 100 containing all components.
   - Never invent periods that are actually components inside a period.
2. COMPONENTS:
   - Inside each period, extract every grading component (e.g., "Quizzes", "Labs", "Class Standing", "Midterm Exam").
   - Component weights within a period MUST sum to 100.
   - Do not invent wrapper categories (e.g., if "Prelim Exam" is 20% and "Midterm Exam" is 40% of Midterm, keep them as separate components).
3. ITEMS:
   - If a component lists specific graded items (e.g., "Quiz 1", "Quiz 2", "Project 1", or "3 Quizzes"), put each item in "items".
   - If item weights are given, include them (summing to 100); if items are equally weighted, split 100 evenly or omit individual item weight (0).
   - If a component is a single exam/deliverable (e.g., "Final Exam 40% out of 50 pts"), include one item inside "items" with the exam name, weight 100, and its max score (default 100 if unspecified).
4. MAX SCORES:
   - Extract point totals / max scores whenever mentioned (e.g., "out of 50" -> max: 50); default to 100 if not stated.
5. Ignore course descriptions, attendance rules unless graded, policies, and schedules.`;

    const parts: any[] = [{ text: prompt }];

    if (cleanedText) {
      parts.push({ text: `Student syllabus description / notes:\n\n${cleanedText}` });
    }
    if (cleanedCsv) {
      parts.push({ text: `Syllabus table / CSV data:\n\n${cleanedCsv}` });
    }
    if (base64Data) {
      const match = base64Data.match(/^data:(image\/[a-zA-Z0-9-.+]+);base64,(.*)$/);
      if (!match) throw new Error('Invalid image format. Expected data:image/...;base64,...');
      parts.push({
        inlineData: {
          mimeType: match[1],
          data: match[2],
        },
      });
    }

    const { text: rawText, model } = await callGeminiWithFallback(apiKey, parts, {
      temperature: 0,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            weight: { type: 'NUMBER' },
            components: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  name: { type: 'STRING' },
                  weight: { type: 'NUMBER' },
                  max: { type: 'NUMBER' },
                  items: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        name: { type: 'STRING' },
                        weight: { type: 'NUMBER' },
                        max: { type: 'NUMBER' },
                      },
                      required: ['name'],
                    },
                  },
                },
                required: ['name', 'weight'],
              },
            },
          },
          required: ['name', 'weight', 'components'],
        },
      },
    });

    let generatedText = rawText.trim();
    const jsonMatch = generatedText.match(/\[[\s\S]*\]/);
    if (jsonMatch) generatedText = jsonMatch[0];

    let parsedRaw: any[];
    try {
      parsedRaw = JSON.parse(generatedText);
    } catch {
      throw new Error('AI returned invalid JSON format.');
    }

    if (!Array.isArray(parsedRaw)) {
      throw new Error('AI did not return a grading structure.');
    }

    const normalized = normalizePeriods(parsedRaw);
    if (normalized.length === 0) {
      throw new Error('Could not extract a grading breakdown. Try adding clearer weights or a sharper image.');
    }

    console.log(`[parse-syllabus] extracted ${normalized.length} period(s) via ${model}`);

    return new Response(JSON.stringify(normalized), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (error: unknown) {
    // A failed scan should not cost the student one of their daily requests.
    await quota.refund();
    const message = error instanceof Error ? error.message : String(error);
    console.error('[parse-syllabus] error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
