# API contract (web and api both follow this)

All routes under `/api`. Session is an httpOnly cookie. Errors: `{ "error": "message safe to show" }` with HTTP status.
The web app proxies `/api/*` to the API (Next.js rewrite), so the browser sees one origin.

## Auth
- `POST /api/auth/signup {email, password}` -> 201 `{user:{id,email}}` | 400 | 409
- `POST /api/auth/login {email, password}` -> `{user}` | 400 | 401 | 429
- `POST /api/auth/logout` -> `{ok:true}`
- `GET /api/auth/me` -> `{user}` | 401
- `DELETE /api/auth/me` -> deletes account and all data

## Documents
`Doc` = `{ id, title, createdAt, updatedAt, current: Version | null, pending: Version | null }`
`Version` = `{ id, versionNo, filename, mime, sizeBytes, pageCount, status: "processing"|"ready"|"failed", progress (0-100), error, warning, summary, suggestedQuestions: string[] | null, createdAt }`
`current` = the version answers come from. `pending` = a newer version still processing or failed (old one stays current until it is ready).

- `GET /api/documents` -> `{documents: Doc[]}`
- `POST /api/documents` multipart `file` -> 202 `{document: Doc}` | 400 (type, size, empty) | 409 `{error, existingDocumentId}` exact duplicate | 409 `{error, sameNameDocumentId}` same filename exists (client then asks: replace or keep both; to keep both resend with `?keepBoth=1`)
- `POST /api/documents/:id/versions` multipart `file` -> 202 `{document: Doc}` | 404 | 409 identical to current
- `POST /api/documents/:id/retry` -> 202 `{document}` | 404 | 409
- `DELETE /api/documents/:id` -> `{ok:true, removed:{chunks, messagesErased}}` | 404
- `GET /api/documents/:id/file` -> current file bytes inline (PDF opens in browser; supports `#page=N`) | 404

## Chat
`Citation` = `{ n, documentId|null, docTitle, versionNo, page|null, quote|null, stale: boolean }` (stale = source replaced or deleted)
`Message` = `{ id, role:"user"|"assistant", content, status:"answered"|"refused"|"removed", citations: Citation[], createdAt }`

- `GET /api/conversations` -> `{conversations:[{id,title,createdAt}]}`
- `GET /api/conversations/:id` -> `{conversation:{id,title}, messages: Message[]}` | 404
- `DELETE /api/conversations/:id` -> `{ok:true}`
- `POST /api/chat {question, conversationId?, documentIds?}` -> `{conversationId, message: Message, notice?: string}` | 400 empty | 409 no ready documents
  - `notice` e.g. "1 document is still processing and was not searched."
  - Refusal text is fixed: "I could not find this in your documents." (status "refused")
