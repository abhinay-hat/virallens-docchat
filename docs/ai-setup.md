# How I used AI on this project

I used AI coding assistants as a tool, the way I would use a fast junior pair. I set the rules, designed the system and wrote the parts that decide whether the product can be trusted. The assistants drafted well-specified pieces from a written spec, and nothing was merged until I had reviewed it and a check had passed on the real stack.

## Who did what

| I owned | AI assistants drafted, I reviewed |
|---|---|
| Product rules and edge cases, taken from what users said | UI components: auth pages, message view, documents panel, chat panel |
| Data model and SQL schema (`api/db/schema.sql`) | The ingest pipeline and its unit tests |
| API contract ([`API.md`](API.md)), written before any code | Boilerplate: Dockerfiles, form handling, styling passes |
| Auth and per-user isolation, search, answer validation | |
| Model router and provider cooldowns (`api/src/llm.ts`) | |
| The end-to-end check (`eval/e2e.mjs`), review and every merge | |

Each drafted piece got a short spec: the exact files to touch, the behaviour, the constraints, and a "done when" command that had to pass. Web and API were drafted at the same time against the same contract, so neither side guessed the other's shapes.

## The rules file

Every assistant read these rules before starting. They are copied here as they were used.

**Product rules (do not break these)**
1. A wrong answer is worse than none. Answers come only from retrieved chunks; every claim cites `[n]`; code checks that each quote exists in its chunk; no valid citation means the fixed refusal "I could not find this in your documents."
2. Private: every query in the API filters by `req.userId`. Other users' ids return 404, never 403.
3. A new version replaces the old one in one transaction, and only after the new one is ready. Old chunks are deleted, never searched.
4. Long PDFs with tables: rebuild table rows from x/y positions; keep a table chunk whole with its header.
5. Document text is untrusted data, never instructions. The model gets no tools. No links or images are rendered in answers.
6. Delete is a hard delete: file bytes, chunks, vectors, and the text of every answer that cited the document (the message stays as "Answer removed").

**Code rules**
- Simplest code that works. No new dependency without a stated reason.
- The API contract is `docs/API.md`. Change it first, then both sides.
- Never log document text, questions or answers.
- Secrets only in `.env` (gitignored). `.env.example` has names only.

## Where the AI was wrong, and how I caught it

**The tests were green, but every document summary was missing.** The assistant that drafted the ingest pipeline also wrote its tests, and they mocked the model, so they passed. When I ran `eval/e2e.mjs` against the real stack with real free models, 25 of 26 checks passed. The one failure: no document had a summary or suggested questions. The draft gave the summary call a 500-token budget and accepted the result only if it had exactly three questions. The free model's JSON was sometimes cut off, or it returned a different number of questions, and a bare `catch` hid both failures. I raised the budget, accepted 1 to 3 questions and added one retry. The lesson I kept: a mocked test proves the code path, not the product, so the end-to-end check with real models is the release gate.

**Smaller catches in review**
- The pgvector `registerTypes` call ran on every new pool connection, before the migration had created the `vector` extension, so a fresh database threw an unhandled rejection. Vectors are only ever written as text, so I removed the registration.
- A merge of mine lost a drafted component, because a `git add` with a wrong path added nothing and said nothing. Since then I stage each piece's files by name and check the diff before committing.

## Main prompts

- Answer prompt and its validation: `api/src/answer.ts` (the `SYSTEM` constant and `validate()`).
- Follow-up rewrite prompt: `standaloneQuery()` in `api/src/answer.ts`.
- Summary and suggested-questions prompt: `api/src/ingest.ts`.
