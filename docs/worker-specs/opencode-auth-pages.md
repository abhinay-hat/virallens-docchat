# Task
Build the login and signup pages for docchat.

# Context
docchat is a "chat with your documents" app. Shared rules are below. The app shell is web/src/app/page.tsx (copy its style). API client: web/src/lib/api.ts (`api.login`, `api.signup`, `ApiError`).

# Files
- Create: web/src/components/AuthForm.tsx  (default export `AuthForm({ mode }: { mode: "login" | "signup" })`)
- Create: web/src/app/login/page.tsx  (renders <AuthForm mode="login" />)
- Create: web/src/app/signup/page.tsx  (renders <AuthForm mode="signup" />)
- Do NOT touch: anything else.

# Behaviour
- Centered card (max-w-sm): app name "docchat", one line "Ask questions about your own documents. Every answer shows its source.", email input, password input (signup: hint "At least 8 characters"), primary submit button ("Log in" / "Create account"), link to the other page ("No account? Sign up" / "Have an account? Log in").
- Client check before submit: email contains "@", password length >= 8 (signup) or >= 1 (login); show inline error.
- On submit: disable button and show "Please wait…"; call api.login or api.signup; on success `location.href = "/"`; on ApiError show its message in a role="alert" box.
- Under the form, small muted text: "Your documents are private to your account. Deleting a document removes it and every answer that quoted it."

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