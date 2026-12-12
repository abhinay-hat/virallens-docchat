"use client";

import { useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";

export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const signup = mode === "signup";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!email.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    if (signup && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!signup && password.length < 1) {
      setError("Enter your password.");
      return;
    }
    setBusy(true);
    try {
      await (signup ? api.signup(email, password) : api.login(email, password));
      location.href = "/";
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh bg-paper lg:grid-cols-[1.1fr_1fr]">
      <section className="hidden flex-col justify-between border-r border-ink-200 bg-ink-100/60 p-12 lg:flex">
        <p className="font-serif text-2xl font-medium tracking-[-0.02em] text-ink-950">doc<span className="mark px-0">chat</span></p>
        <div className="max-w-lg">
          <p className="font-serif text-5xl font-medium leading-[1.08] tracking-[-0.025em] text-ink-950 text-balance">
            Ask your documents. <span className="mark px-0">Every answer shows its page.</span>
          </p>
          <figure className="mt-10 rounded-xl border border-ink-200 bg-white p-5 shadow-[0_8px_32px_-16px_oklch(0.2_0.01_60/0.25)]">
            <p className="font-serif text-[17px] leading-relaxed text-ink-900">
              The monthly fee for Premier Plus is INR 600
              <span className="mx-0.5 inline-flex h-[1.15rem] min-w-[1.15rem] -translate-y-px items-center justify-center rounded-[5px] bg-accent-100 px-1 align-middle text-[11px] font-semibold text-accent-800">1</span>
            </p>
            <figcaption className="mt-3 border-t border-ink-100 pt-3 text-[13px] text-ink-500">
              fees.pdf · v1 · page 1: <span className="font-serif text-[15px] text-ink-800"><span className="mark">Premier Plus | INR 600 | INR 1,00,000</span></span>
            </figcaption>
          </figure>
        </div>
        <p className="text-xs text-ink-500">If the answer is not in your documents, docchat says so instead of guessing.</p>
      </section>
      <div className="flex items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm">
        <p className="font-serif text-2xl font-medium tracking-[-0.02em] text-ink-950 lg:hidden">doc<span className="mark px-0">chat</span></p>
        <h1 className="mt-6 font-serif text-3xl font-medium tracking-[-0.02em] text-ink-950 lg:mt-0">
          {signup ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-1.5 text-sm text-ink-600">
          Ask questions about your own documents. Every answer shows its source.
        </p>

        <form className="mt-8 space-y-4" onSubmit={onSubmit} noValidate>
          <div className="space-y-1">
            <label htmlFor="email" className="block text-sm font-medium text-ink-900">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full rounded-md border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 hover:border-ink-300 focus-visible:border-accent-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/30"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="password" className="block text-sm font-medium text-ink-900">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full rounded-md border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 hover:border-ink-300 focus-visible:border-accent-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/30"
            />
            {signup && <p className="text-xs text-ink-500">At least 8 characters</p>}
          </div>

          {error && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-accent-700 px-3 py-2.5 text-sm font-medium text-white hover:bg-accent-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {busy ? (signup ? "Creating account…" : "Logging in…") : signup ? "Create account" : "Log in"}
          </button>
        </form>

        <p className="mt-4 text-sm text-ink-600">
          {signup ? (
            <Link href="/login" className="font-medium text-accent-700 underline-offset-2 hover:underline">
              Have an account? Log in
            </Link>
          ) : (
            <Link href="/signup" className="font-medium text-accent-700 underline-offset-2 hover:underline">
              No account? Sign up
            </Link>
          )}
        </p>

        <p className="mt-6 text-xs text-ink-500">
          Your documents are private to your account. Deleting a document removes it and every answer that quoted it.
        </p>
      </div>
      </div>
    </main>
  );
}
