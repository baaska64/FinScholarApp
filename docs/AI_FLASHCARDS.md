# AI flashcard maker — design sketch

Status: **sketch, not built** (2026-12-17). Builds on the AI daily limit and privacy note that shipped alongside this doc.

## What the student does

1. Study tab → a deck's **+** menu (next to *Import*) → **Make cards with AI**.
2. A sheet like AutoConfig: paste notes **or** add a photo of a page (one image per request), pick a card style — *Q&A* (`basic`), *Fill in the blank* (`cloze`) or *Both* — and an amount (*~10 / ~20 / ~30*).
3. The privacy line (`AiPrivacyNote`) sits above the button, as on every AI screen.
4. Fin works for a few seconds, then shows a **review list**: every proposed card with a checkbox (all on), editable inline, duplicates of cards already in the deck pre-unchecked and labelled.
5. **Add N cards** → they land in the deck as normal notes. Nothing is saved before this step.

The review step is the point: the model will sometimes be wrong, and the existing import flow already proved students trust a preview they can prune.

## Pieces

### Edge function `supabase/functions/make-flashcards/index.ts`
Same skeleton as `parse-syllabus` (model fallback chain, per-model timeout, JSON extraction), plus:
- `takeAiQuota(req, 'make-flashcards', corsHeaders)` first, `quota.refund()` in the catch — the shared daily limit from `_shared/aiQuota.ts`. One generation = one request.
- Input: `{ text?: string, base64Data?: string, style: 'qa' | 'cloze' | 'both', count: 10 | 20 | 30 }`. Reject text over ~20k characters (≈5k tokens) and more than one image — keeps each call well inside the free tier's per-minute token budget.
- `generationConfig`: `temperature: 0.4`, `responseMimeType: 'application/json'`, `maxOutputTokens: 4096`, `thinkingLevel: 'LOW'` on 3.1 Flash-Lite.
- Output: `[{ "kind": "basic" | "cloze", "front": string, "back": string }]`, where a cloze `front` uses the app's own `{{c1::answer}}` syntax so `buildNoteCards` (components/study/notes.ts) turns it into one card per blank with no new code.
- Prompt rules: only facts present in the source; one idea per card; fronts under ~120 characters; no "according to the text"; skip page furniture (headers, page numbers); answer in the language of the source.

### Pure logic `components/study/aiCards.ts` (tested)
- `sanitizeAiCards(raw, existing)` → `{ drafts: NoteDraft[], dropped: { reason }[] }`: coerce kinds to `basic`/`cloze`, trim, drop empties, drop malformed cloze (no `{{c…::…}}`), cap at the requested count, flag duplicates against the deck with the same normaliser `analyzeImport` uses.
- `aiCardsRequest(input)` → validated request body / user-facing error (too long, empty).
- Tests in `__tests__/ai-cards.test.js`: malformed JSON pieces, cloze validation, duplicate flagging, caps — the model's output is untrusted input.

### Screen
- `components/study/AiCardsSheet.tsx` (a `KeyboardSheet`, drafts held locally, nothing written until confirm).
- Confirm reuses `handleConfirmImport`'s tail in `app/(tabs)/flashcards.tsx`: `buildNoteCards(draft, [], generateId, now + i)` per draft, one `persist(...)`. No ledger shape change; AI cards are ordinary notes (optionally tagged `ai`).
- Calls go through `invokeAiFunction` (utils/aiImage.ts), so the install id header, retries for transient errors and the daily-limit message come for free.

## Limits and cost

- Shares the daily allowance with the scanners: signed-in 10/day, Pro 40/day, guest 5/day per install, all guests together 150/day (`AI_DAILY_LIMITS`). Generation is the feature most likely to be used daily, so consider giving it its own bucket later (e.g. a `kind` column on `ai_usage`) if scans start getting crowded out.
- Free tier: ~500 requests/day on the primary model, more across the fallback chain — comfortably enough for the current user base. Paid, if outgrown: ≈5k in + 2k out ≈ **$0.004 per deck** on 3.1 Flash-Lite (pricing as of Dec 2026; several 3.x prices change 2027-01-01).
- Free vs Pro: everyone gets it within their daily limit; Pro's higher limit is the upsell. No client-side Pro gate needed — the server enforces the numbers.

## Privacy

- Notes and photos go to Google Gemini; on the free tier Google may use them to improve its products. Covered by `AiPrivacyNote` on the sheet, the AI paragraph in `app/terms.tsx`, the hosted Privacy Policy and the Play Console Data safety answers (see `docs/SESSION_HANDOFF.md`).
- Only the submitted text/image is sent — never the deck, the ledger or the student's identity (the function sees a user id or install id for counting, and does not forward it).

## Open questions

1. PDF input: worth it? Needs a page limit and either client-side text extraction or Gemini's PDF input (more tokens per request).
2. "Make cards from this subject's syllabus" shortcut from Grades, reusing the AutoConfig photo.
3. Separate daily bucket for generation vs scans (see above).
