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
  { id: 'gemini-flash-latest' },
];

const MODEL_TIMEOUT_MS = 18_000;

const RETRYABLE_STATUS = new Set([404, 429, 500, 502, 503, 504, 529]);
const VALID_TYPES = new Set(['enrollment', 'drop_deadline', 'finals', 'holiday', 'org_event', 'custom']);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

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
      console.error(`[parse-calendar] ${model.id} timed out / network error:`, msg);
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
    console.error(`[parse-calendar] ${model.id} failed (${response.status}):`, msg);
    lastError = msg;

    const isConfigOrDeprecation =
      response.status === 400 && /thinking|no longer available|not found|deprecated/i.test(msg);
    if (!RETRYABLE_STATUS.has(response.status) && !isConfigOrDeprecation) {
      break;
    }
  }

  throw new Error(lastError);
}

function normalizeEvents(raw: any[]): any[] {
  return raw
    .filter((evt) => evt && typeof evt === 'object')
    .map((evt) => {
      const title = String(evt.title || '').trim();
      const date = String(evt.date || '').trim();
      if (!title || !ISO_DATE.test(date)) return null;

      let dateEnd: string | null = typeof evt.date_end === 'string' ? evt.date_end.trim() : null;
      if (!dateEnd || !ISO_DATE.test(dateEnd) || dateEnd <= date) {
        dateEnd = null;
      }

      const rawType = String(evt.type || 'custom').trim().toLowerCase();
      const type = VALID_TYPES.has(rawType) ? rawType : 'custom';

      const idx = Number(evt.target_semester_index);
      const target_semester_index = Number.isInteger(idx) && idx >= 1 && idx <= 6 ? idx : 1;

      return {
        title,
        date,
        date_end: dateEnd,
        type,
        target_semester_index,
      };
    })
    .filter(Boolean);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Per-caller daily limit; the shared Gemini free tier is ~500 requests/day.
  const quota = await takeAiQuota(req, 'parse-calendar', corsHeaders);
  if (!quota.ok) return quota.response;

  try {
    const { base64Data, customInstructions } = await req.json();

    if (!base64Data) {
      throw new Error('Missing base64Data');
    }

    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not set in the Edge Function secrets.');
    }

    const match = base64Data.match(/^data:(image\/[a-zA-Z0-9-.+]+);base64,(.*)$/);
    if (!match) throw new Error('Invalid image format. Expected data:image/...;base64,...');
    const mimeType = match[1];
    const rawBase64 = match[2];

    const prompt = `You are an expert academic calendar parser for a global student planner.
Extract every significant academic event and milestone from the provided academic calendar image.

RULES:
1. Extract all key dates: enrollment/registration, add/drop/withdrawal deadlines, start/end of classes, midterms/finals/exam weeks, holidays/breaks, graduation/commencement, and campus events.
2. Assign "target_semester_index" (integer starting at 1) based on term headings (e.g., 1st Semester / Fall / Term 1 -> 1; 2nd Semester / Spring / Term 2 -> 2; Summer / Term 3 -> 3). Default to 1 if no term division is shown.
3. Format every date as strict ISO "YYYY-MM-DD". Infer the calendar year from the header or surrounding dates when omitted on individual rows.
4. Set "date_end" ONLY for multi-day ranges (e.g., "Oct 15–20" -> date: "2026-10-15", date_end: "2026-10-20"). For single-day events, set "date_end" to null.
5. Classify "type" as exactly one of:
   - "enrollment" (registration, advising, enlistment, tuition/payment deadlines)
   - "drop_deadline" (add/drop, withdrawal, grade submission deadlines)
   - "finals" (prelims, midterms, final exams, exam weeks)
   - "holiday" (public holidays, breaks, no-class days, vacations)
   - "org_event" (orientation, homecoming, sports fest, campus/org events)
   - "custom" (start/end of classes, graduation, anything else)
6. Keep titles concise and clean. Do not invent dates that are not shown.
${customInstructions ? `
Additional user instructions:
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
              title: { type: 'STRING' },
              date: { type: 'STRING' },
              date_end: { type: 'STRING', nullable: true },
              type: {
                type: 'STRING',
                enum: ['enrollment', 'drop_deadline', 'finals', 'holiday', 'org_event', 'custom'],
              },
              target_semester_index: { type: 'INTEGER' },
            },
            required: ['title', 'date', 'type', 'target_semester_index'],
          },
        },
      }
    );

    let generatedText = rawText.trim();
    const jsonMatch = generatedText.match(/\[[\s\S]*\]/);
    if (jsonMatch) generatedText = jsonMatch[0];

    let parsedRaw: any[];
    try {
      parsedRaw = JSON.parse(generatedText);
    } catch {
      throw new Error('AI returned invalid JSON format.');
    }

    const events = Array.isArray(parsedRaw) ? normalizeEvents(parsedRaw) : [];
    if (events.length === 0) {
      throw new Error('Could not detect any valid events from the image. Please try a clearer image.');
    }

    console.log(`[parse-calendar] extracted ${events.length} event(s) via ${model}`);

    return new Response(JSON.stringify(events), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (error: unknown) {
    // A failed scan should not cost the student one of their daily requests.
    await quota.refund();
    const message = error instanceof Error ? error.message : String(error);
    console.error('[parse-calendar] error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
