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
    <main className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="text-lg font-semibold">docchat</h1>
        <p className="mt-1 text-sm text-slate-600">
          Ask questions about your own documents. Every answer shows its source.
        </p>

        <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
          <div className="space-y-1">
            <label htmlFor="email" className="block text-sm font-medium text-slate-900">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="password" className="block text-sm font-medium text-slate-900">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            />
            {signup && <p className="text-xs text-slate-500">At least 8 characters</p>}
          </div>

          {error && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {busy ? "Please wait…" : signup ? "Create account" : "Log in"}
          </button>
        </form>

        <p className="mt-4 text-sm text-slate-600">
          {signup ? (
            <Link href="/login" className="text-indigo-600 hover:underline">
              Have an account? Log in
            </Link>
          ) : (
            <Link href="/signup" className="text-indigo-600 hover:underline">
              No account? Sign up
            </Link>
          )}
        </p>

        <p className="mt-6 text-xs text-slate-500">
          Your documents are private to your account. Deleting a document removes it and every answer that quoted it.
        </p>
      </div>
    </main>
  );
}
