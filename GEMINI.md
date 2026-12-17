# Orchestration & Delegation Policy (Antigravity Primary)

Use **Google Antigravity** as the high-volume orchestrator and builder (~70–80% of turns), and reserve the user's **Claude subscription** as a surgical specialist (~20–30% of turns) via T3 Code's `delegate_task` to keep Claude token burn low.

## Target Model for Claude Delegations

- **Provider:** `claudeAgent` (Claude — the user's Claude subscription, not Antigravity's model catalog)
- **Model:** `claude-opus-5-5` (Claude Opus 5.5) for all delegated specialist tasks (complex logic, deep debugging, and code reviews)
- Call `orchestrator_capabilities` once per thread before the first `delegate_task`.

## Work Split

### Handle directly in Antigravity (~70–80%)
- All repo exploration, file searches, reading docs/logs, and gathering context (use `graphify` CLI against `graphify-out/graph.json` first)
- Planning, feature scaffolding, UI/layout/styling, wiring, CRUD, and routine refactors
- Writing and updating tests, running `npx tsc --noEmit` and `npm test`, and keeping `APP_CONTEXT.md` and `docs/SESSION_HANDOFF.md` proactively up to date
- Fixing small review findings returned by Claude (never spin up a new Claude delegate for minor fixes)

### Delegate to Claude Opus 5.5 via `delegate_task` (~20–30%)
- **Complex logic & algorithms:** e.g., FSRS-6 scheduling, sync conflict resolution/throttling, grade calculation trees, schedule/attendance/calendar edge-case math
- **Deep debugging:** non-obvious race conditions, state desyncs, subtle regressions — *only after* Antigravity has already reproduced/triaged and narrowed down logs and candidate files
- **Code & architecture reviews:** focused review of non-trivial diffs before declaring work done

## Pre-Scoping Contract (Required before every `delegate_task`)

Follow the `delegate-claude` skill (`.agents/skills/delegate-claude/SKILL.md`) for the brief template and checklist:

1. **Never send Claude into the repo blind.** Do all discovery in Antigravity first (using `graphify def`, `graphify callers`, `graphify query`, `graphify outline`, etc.).
2. **Write a clean, self-contained brief** with exact objective, exact file paths + line ranges (or diff hunk), relevant FinScholar invariants, verification commands (`npx tsc --noEmit` and `npm test`), and an explicit instruction to stay within the listed files and consult `graphify` before raw grep/reads.
3. **Use isolated Git worktrees (`isolation: "worktree"`)** for risky/multi-file implementation work or parallel edits; skip worktrees for read-only reviews or small single-file surgical edits. Because `graphify-out/` is gitignored, include `--graph "E:/FinScholarApp/graphify-out/graph.json"` in worktree briefs so Claude can still query the graph immediately.
4. **Verify & refresh:** before finishing code edits, follow the `verify-finscholar` skill (`.agents/skills/verify-finscholar/SKILL.md`) and run `graphify update .` (AST-only, no LLM cost) so the graph stays accurate.
