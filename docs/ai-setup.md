# AI setup

## How the work was split

```mermaid
flowchart LR
  L[Lead: Claude Code, design + contracts + review + integration] -->|writes spec + API contract| O[OpenCode, DeepSeek Flash: auth pages, message view]
  L -->|writes spec| C[Cursor agent: documents panel, chat routes]
  L -->|writes spec| X[Codex: ingest pipeline, chat panel]
  O -->|branch in a git worktree, gated| L
  C -->|files| L
  X -->|files| L
  L -->|runs tests + eval/e2e.mjs on the real stack| R[Merge or fix]
```

- **Lead (Claude Code):** product spec, edge cases, data model, `docs/API.md` contract, `CLAUDE.md`, auth, the OpenRouter client, search and answer validation, review of every worker's output, the end-to-end check, and this README.
- **Workers:** each got one written spec with exact files, behaviour, constraints and a "done when" command. Examples: [`worker-specs/`](worker-specs/). OpenCode runs inside a separate git worktree and a gate script rejects changes to files outside the spec, edited tests, new dependencies, or skipped tests.
- **Rules file:** [`CLAUDE.md`](../CLAUDE.md) holds the six product rules from the brief and the code rules. Every worker was told to read it first.
- **Contract first:** web and api were built at the same time by different tools against [`API.md`](API.md), so neither side had to guess shapes.

## Where the AI was wrong, and how I caught it

**The tests were green, but every document summary was missing.** The ingest worker wrote tests that mock the LLM, and they passed. When I ran `eval/e2e.mjs` against the real stack with real free models, 25 of 26 checks passed. The one failure: no document had a summary or suggested questions. The worker had given the summary call a 500-token budget and accepted the result only if it had exactly three questions. The free model's JSON was sometimes cut off, or it returned a different number of questions, and the `catch` hid both failures. Fix: a larger budget, accept 1 to 3 questions, one retry. The lesson I kept: a mocked test proves the code path, not the product, so the end-to-end check with real models is the release gate.

**Smaller catches during review:**
- The pgvector `registerTypes` call ran on every new pool connection, before the migration had created the `vector` extension, so a fresh database threw an unhandled rejection in tests. The vectors are only ever written as text, so I removed the registration.
- A worker's first ChatPanel run failed silently because the CLI waited on stdin; the run log showed it, and the rerun closed stdin.
- One of my own merges lost a worker's files, because a `git add` with a missing path added nothing. I re-ran that worker's spec rather than retype the files by hand, and now commit each worker's paths explicitly.

## Main prompts

- Answer prompt and validation: `api/src/answer.ts` (`SYSTEM` constant and `validate()`).
- Summary prompt: `api/src/ingest.ts`.
- Worker specs: `docs/worker-specs/`.
