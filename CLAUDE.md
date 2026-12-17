# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Delegated Specialist Mode

In this project, Google Antigravity acts as the primary orchestrator and builder (~70–80% of turns), and Claude is reserved as a surgical specialist for complex logic, deep debugging, and code reviews.

When invoked via `delegate_task`:
- Stay strictly within the pre-scoped brief, target files, and line ranges handed to you. Do not run broad repo explorations or read unrelated files.
- If you need surrounding symbol context, query Graphify first (`graphify def`, `graphify callers`, `graphify callees`, `graphify outline`, `graphify query`) before falling back to raw grep/reads. Inside a git worktree where `graphify-out/graph.json` is absent, pass `--graph "E:/FinScholarApp/graphify-out/graph.json"`.
- Do not spawn subagents unless the brief explicitly asks for them.
- Return concise, high-signal findings or targeted edits, and run `npx tsc --noEmit` and `npm test` if you modified code.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
