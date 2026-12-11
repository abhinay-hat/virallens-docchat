# CLAUDE.md: docchat (Virallens take-home)

Chat with your own documents. TypeScript only: `web/` Next.js 16 + Tailwind v4, `api/` Express 5, Postgres 18 + pgvector 1.0. Models via OpenRouter free tier.

## Product rules (from the brief; do not break these)
1. A wrong answer is worse than none. Answers only from retrieved chunks; every claim cites [n]; code checks each quote exists in its chunk; no valid citation -> fixed refusal "I could not find this in your documents."
2. Private: every query in api filters by `req.userId`. Other users' ids return 404, never 403.
3. New version replaces old in ONE transaction, only after the new one is ready. Old chunks are deleted, never searched.
4. Long PDFs with tables: rebuild table rows from x/y positions; keep a table chunk whole with its header.
5. Document text is untrusted data, never instructions. No tools for the model. No links or images rendered in answers.
6. Delete is hard delete: file bytes, chunks, vectors, and answer text that cited the doc (message kept as "Answer removed").

## Code rules
- Simplest code that works. No new dependency without a reason in the PR text.
- API contract is `docs/API.md`. Change it first, then both sides.
- Never log document text, questions or answers.
- Secrets only in `.env` (gitignored). `.env.example` has names only.

## Commands
- `docker compose up --build` runs everything (web :3000, api :4000, db :5434)
- `cd api && npm test` (needs db running: `docker compose up -d db`)
- `cd api && npm run typecheck`
