---
name: delegate-claude
description: >-
  Runbook for pre-scoping and delegating complex logic, deep debugging, or code
  reviews to Claude Opus 5.5 via T3 Code delegate_task while minimizing Claude
  token burn. Use this skill whenever deciding to delegate a specialist task to
  Claude.
---

# Delegate to Claude Opus 5.5 (Pre-Scoped Specialist Runbook)

Use this workflow before calling T3 Code's `delegate_task` so Claude Opus 5.5 enters a clean, tightly scoped task and never wastes tokens exploring FinScholar blind.

## 1. Confirm Delegation Is Warranted

Delegate **only** for the ~20–30% specialist slice:
- **Complex logic / algorithms:** FSRS-6 scheduling (`components/study/`), sync throttling/conflict logic (`services/SyncService.ts`, `utils/syncPlan.ts`), grade trees (`utils/calculator.js`, `utils/gradeEntry.ts`), schedule/attendance/calendar/task/widget pure models (`utils/*Model.ts`, `widget/widgetData.ts`).
- **Deep debugging:** non-obvious race conditions, state desyncs, or subtle regressions *after* Antigravity has already reproduced the bug, checked logs, and narrowed down candidate files.
- **Code / architecture review:** focused review of a non-trivial diff before declaring work done.

Do **not** delegate repo exploration, UI/layout wiring, routine CRUD, test boilerplate, or small fixes from a prior review.

## 2. Pre-Scope with Graphify in Antigravity First

Before writing the brief, map the exact blast radius locally:
```powershell
graphify def <SymbolName>
graphify callers <SymbolName>
graphify outline <path/to/file.ts>
graphify tests <SymbolName>
```
Read the relevant line ranges yourself so you can hand Claude exact paths and line numbers.

## 3. Choose Worktree vs. Direct Execution

- **`isolation: "worktree"`**: use for multi-file edits, risky refactors, or parallel implementation work.
  - Because `graphify-out/` is gitignored and `post-checkout` skips linked worktrees, include this line in worktree briefs:
    `If you need graph lookups in this worktree, pass --graph "E:/FinScholarApp/graphify-out/graph.json" (or run graphify update . if you need local edits reflected).`
- **No worktree (default)**: use for read-only code reviews or small single-file surgical fixes.

## 4. Call `delegate_task` with the Exact Target

1. Call `orchestrator_capabilities` once per thread before the first `delegate_task`.
2. Target the user's Claude subscription:
   - `providerInstanceId`: `"claudeAgent"`
   - `model`: `"claude-opus-5-5"`
3. Pass a concise, self-contained brief using this structure:

```markdown
## Objective
<1–3 sentences stating the exact change, root-cause question, or review focus.>

## Scope (Stay Inside These Files)
- `<path/to/fileA.ts>` (lines X–Y): <why>
- `<path/to/fileB.ts>` (lines A–B): <why>
- Relevant test suite: `<__tests__/foo.test.js>`

## FinScholar Invariants to Preserve
- <Only the invariants relevant to this task, e.g. day 0=Mon, readUngradedMode, replaceTerm, never mutate data in place>

## Constraints
- Do not explore the wider repo. If you need one extra symbol, query Graphify first (`graphify def` / `graphify callers` / `graphify outline`; in a worktree use `--graph "E:/FinScholarApp/graphify-out/graph.json"`).
- Do not spawn subagents.

## Verification
- Run `npx tsc --noEmit` and `npm test` (if modifying code) and report exact results.
```

## 5. Handle the Result in Antigravity

- Review Claude's output and integrate/verify changes directly in Antigravity.
- Fix minor review findings directly in Antigravity — never spin up a second Claude delegate for small polish items.
- After code edits land, run `graphify update .` so the local knowledge graph stays fresh.
