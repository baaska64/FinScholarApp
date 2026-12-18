---
name: verify-finscholar
description: >-
  FinScholar pre-completion verification checklist. Use this skill after making
  code edits to run static checks, unit tests, FinScholar invariant audits,
  APP_CONTEXT.md & docs/SESSION_HANDOFF.md freshness checks, and Graphify graph
  update before declaring work done.
---

# Verify FinScholar Changes

Run this checklist in Antigravity before declaring non-trivial code changes complete.

## 1. Static Type Check & Test Suite

Run both gates from `E:\FinScholarApp`:
```powershell
npx tsc --noEmit
npm test
```
If adding a new test file under `__tests__/`, verify it is imported and invoked inside `scripts/run-tests.js` (otherwise the custom runner silently skips it).

## 2. FinScholar Invariant Spot-Check (On Modified Files)

Verify the changed lines did not violate known repo traps:
- **No function `style` props** (`style={({ pressed }) => ...}` is silently dropped by `patches/react-native-css-interop+0.2.6.patch`).
- **Dark mode & theming:** `useColorScheme()` imported from `nativewind` (not `react-native`); theme changes go through `ThemeService.set`, using graphite tokens from `constants/Theme.ts`.
- **Ledger mutations:** never mutate `data` in place; use clone + `SyncService.pushLocalChanges(nd)` (or `replaceTerm` + `commit` on Schedule hot paths).
- **Date & day math:** `day` is `0 = Monday … 6 = Sunday`; calendar dates never go through UTC `toISOString()`.
- **Grades:** any grade calculation passes `readUngradedMode(settings)` to `calculateSubject` / `calculateSemester` / `calculateYear` / `calculateCumulative`.
- **Tab listeners:** any `SyncService.subscribeDataChange` in a tab checks `useFocusedRef()` and pairs with `useFocusEffect`.
- **Widgets:** `allowFontScaling={false}`, single-line text, Latin-1 copy, `OPEN_URI` deep links, and `WIDGET_REGISTRY` synced with `app.json`.

## 3. Docs & Knowledge Graph Sync

- **Architecture / UI / business-logic change?** Proactively update `APP_CONTEXT.md` (required by `AGENTS.md`).
- **Completed milestone, workflow/tooling/backend change, or session wrap-up?** Proactively update `docs/SESSION_HANDOFF.md` (required by `AGENTS.md`) so the next session inherits every active workflow, deployed version, and exact next step without being asked.
- **Refresh Graphify:** run `graphify update .` (AST-only, ~1–2s incremental, zero LLM cost) so `graphify-out/graph.json` reflects any new or moved symbols for future Antigravity turns and Claude delegates.
