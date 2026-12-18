import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { AI_QUOTA_HEADERS, takeAiQuota } from '../_shared/aiQuota.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': AI_QUOTA_HEADERS,
};

const MODELS: Array<{ id: string; thinkingLevel?: 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' }> = [
  // gemini-3.1-flash-lite is consistently fast (2-6s) with less 503 contention than 3.5-flash-lite.
  { id: 'gemini-3.1-flash-lite', thinkingLevel: 'MINIMAL' },
  { id: 'gemini-3.5-flash-lite', thinkingLevel: 'MINIMAL' },
  { id: 'gemini-3.6-flash', thinkingLevel: 'MINIMAL' },
  { id: 'gemini-3.5-flash', thinkingLevel: 'MINIMAL' },
  // Ultimate alias fallback with no thinkingConfig so future Gemini generations never break on config schema.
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
      console.error(`[parse-schedule] ${model.id} timed out / network error:`, msg);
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
    console.error(`[parse-schedule] ${model.id} failed (${response.status}):`, msg);
    lastError = msg;

    const isConfigOrDeprecation =
      response.status === 400 && /thinking|no longer available|not found|deprecated/i.test(msg);
    if (!RETRYABLE_STATUS.has(response.status) && !isConfigOrDeprecation) {
      break;
    }
  }

  throw new Error(lastError);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Per-caller daily limit; the shared Gemini free tier is ~500 requests/day.
  const quota = await takeAiQuota(req, 'parse-schedule', corsHeaders);
  if (!quota.ok) return quota.response;

  try {
    const { base64Data, customInstructions } = await req.json();
    if (!base64Data) throw new Error('Missing base64Data');

    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) throw new Error('GEMINI_API_KEY is not set in the Edge Function secrets.');

    const match = base64Data.match(/^data:(image\/[a-zA-Z0-9-.+]+);base64,(.*)$/);
    if (!match) throw new Error('Invalid image format. Expected data:image/...;base64,...');
    const mimeType = match[1];
    const rawBase64 = match[2];

    const prompt = `You are a schedule parser for a student planner. You will be given an
image of ONE of these, and you must handle either:

  A) A VISUAL TIMETABLE — a weekly grid, where each block sits under a day
     column and spans its time rows.
  B) A STUDY LOAD / ENROLLMENT FORM — a table of enrolled subjects, one row per
     subject, with the days written as a code and the time as a printed range.

Work out which one you are looking at, then output one object per SUBJECT ROW
(for a study load) or per DISTINCT BLOCK (for a timetable).

TRANSCRIBE — DO NOT CALCULATE. Copy what is printed, exactly as printed. The
app converts days and times itself, and its conversion is more reliable than
arithmetic done here.

  - "day": copy the day text verbatim — "MWF", "TTh", "M-F", "Tuesday",
    "Mon/Wed", "MTWThF". Do NOT split a multi-day code into separate objects,
    and do NOT convert it to a number. One row with "MWF" is ONE object whose
    day is "MWF".
  - "startTime" / "endTime": copy the printed clock times — "8:00 AM",
    "1:30 PM", "13:30". Do NOT convert to 24-hour decimals. If only a start is
    shown, leave endTime empty.
  - "name": the subject or course code as printed (e.g. "CSIT227", "IT227 G4").
  - "room": the room or venue if shown, else empty. "instructor": if shown,
    else empty.

Rules:
1. Include EVERY subject or block that appears. Do not summarise or merge.
2. If one subject has two different meeting patterns (e.g. a lecture on MWF and
   a lab on Saturday), output one object per pattern.
3. If a field is not shown, use an empty string — never invent a value.
4. Ignore totals, unit counts, tuition, student details and any other
   non-schedule content.
${customInstructions ? `
Additional user instructions (follow these too):
${customInstructions}` : ''}`;

    const { text: rawText, model } = await callGeminiWithFallback(
      apiKey,
      [
        { text: prompt },
        { inlineData: { mimeType, data: rawBase64 } },
      ],
      {
        temperature: 0,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              day: { type: 'STRING' },
              startTime: { type: 'STRING' },
              endTime: { type: 'STRING' },
              room: { type: 'STRING' },
              instructor: { type: 'STRING' },
            },
            required: ['name', 'day', 'startTime'],
          },
        },
      }
    );

    let ocrText = rawText.trim();
    const jsonMatch = ocrText.match(/\[[\s\S]*\]/);
    if (jsonMatch) ocrText = jsonMatch[0];

    let parsed: any[];
    try {
      parsed = JSON.parse(ocrText);
    } catch {
      throw new Error('AI returned invalid JSON format.');
    }

    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error('Could not extract any schedule entries from the image.');
    }

    console.log(`[parse-schedule] extracted ${parsed.length} entries via ${model}`);

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (error: unknown) {
    // A failed scan should not cost the student one of their daily requests.
    await quota.refund();
    const message = error instanceof Error ? error.message : String(error);
    console.error('[parse-schedule] error:', message);
    return new Response(JSON.stringify({ error: message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});
