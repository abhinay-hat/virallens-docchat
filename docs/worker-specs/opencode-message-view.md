# Task
Build the components that render one chat message with citations, and the source drawer.

# Context
docchat answers questions only from the user's documents. Assistant answers contain markers like "[1]" or "[2]" that refer to `message.citations` (type `Citation` in web/src/lib/api.ts). Trust is the core feature: the user must see where each claim came from in one click.

# Files
- Create: web/src/components/MessageView.tsx  (default export `MessageView({ message, onOpenSource }: { message: Message; onOpenSource: (c: Citation) => void })`)
- Create: web/src/components/SourceDrawer.tsx  (default export `SourceDrawer({ citation, onClose }: { citation: Citation | null; onClose: () => void })`)
- Do NOT touch: anything else.

# Behaviour
MessageView:
- role "user": right-aligned bubble, slate-100 background, plain text (whitespace-pre-wrap).
- role "assistant", status "answered": left-aligned plain text (whitespace-pre-wrap). Render the content as TEXT ONLY: never use dangerouslySetInnerHTML, never render links or images. Replace each "[n]" marker with a small button chip showing n (indigo, aria-label "Source n: <docTitle>, page <page>") that calls onOpenSource(citation with that n); if no citation has that n, render nothing for the marker.
- Under an answered message: a "Sources" list, one card per citation (sorted by n): "[n] <docTitle> · v<versionNo> · page <page>" (omit page part if page is null), the quote in italics in quotes (line-clamp-3) if present; clicking a card calls onOpenSource. If citation.stale: grey card, text "Source replaced by a newer version or deleted", no quote.
- status "refused": left-aligned amber-50 box with the content and one muted line: "The answer was not in your documents, so nothing was guessed."
- status "removed": muted italic content, no sources.
SourceDrawer:
- citation null -> render nothing. Otherwise a right side panel (fixed, w-[28rem], full height, border-l, white, z-20) with a close button (aria-label "Close source", also Escape key closes), title docTitle, "Version v<versionNo>" and "Page <page>" if page, the quote in a highlighted block (bg-yellow-100) or "Quote not available" if null.
- If citation.documentId and not stale: a link-styled button "Open document at page <page>" that opens `api.fileUrl(documentId, page)` in a new tab (window.open with "noopener").

# Constraints
(see shared rules)

# Done when
in web/: `npx tsc --noEmit` and `npx eslint src` pass. Reply with a 3-line summary.
# Shared UI rules (docchat web, Next.js 16 App Router + Tailwind v4, TypeScript strict)
- Read web/src/lib/api.ts for every type and API call. Do not call fetch directly; use `api.*`.
- Client components ("use client"). Import paths use "@/..." (maps to web/src/).
- Style: Tailwind only, calm and plain: white background, slate text (slate-900/600/500), borders slate-200, one accent (indigo-600) for primary buttons and citation chips, red-600 for errors, amber for warnings. Rounded-md, text-sm for UI, no gradients, no emojis, no shadows beyond shadow-sm.
- Accessibility: every button has a visible label or aria-label; inputs have <label>; focus-visible rings (focus-visible:ring-2 ring-indigo-500); errors in role="alert".
- Show API error messages (ApiError.message) to the user as-is; they are written to be shown.
- No new dependencies. No `any`, no eslint-disable, no @ts-ignore.
- Do not run git commit, push, or network commands. Do not touch files outside your list.
- Done when: in web/: `npx tsc --noEmit` and `npx eslint src` pass.


# Rules for this run (added by flash-run)
- If a test or requirement looks wrong or contradictory, STOP and explain it in your reply. Do not modify, skip, weaken or special-case it.
- Edit only the files the spec lists under Edit/Create. Never edit existing tests, package manifests, lockfiles, or lint/test/tsconfig/CI config.
- Do not add dependencies, do not run installs, do not commit or push.
- Do not create scratch, probe or debug files. Test ideas go in the test command output, not in new files.
- You are already in the project directory. Run commands bare (e.g. `node --test`), never prefixed with `cd ... &&`, and never chained with && or ;.
- Finish with: files changed, commands run and their results, anything you were unsure about.