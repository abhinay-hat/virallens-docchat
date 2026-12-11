"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Doc, type User } from "@/lib/api";
import DocumentsPanel from "@/components/DocumentsPanel";
import ChatPanel from "@/components/ChatPanel";

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);

  const refreshDocs = useCallback(async () => {
    const r = await api.listDocuments();
    setDocs(r.documents);
  }, []);

  useEffect(() => {
    api.me().then(r => setUser(r.user)).catch(() => {});
  }, []);

  const busy = docs.some(d => d.current?.status === "processing" || d.pending?.status === "processing");

  // Load once after login, then poll every 2 s while any document is processing.
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const tick = () => api.listDocuments().then(r => { if (alive) setDocs(r.documents); }).catch(() => {});
    tick();
    if (!busy) return () => { alive = false; };
    const t = setInterval(tick, 2000);
    return () => { alive = false; clearInterval(t); };
  }, [user, busy]);

  if (!user) return <main className="grid min-h-screen place-items-center text-slate-500">Loading…</main>;

  return (
    <main className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <h1 className="text-lg font-semibold">docchat</h1>
        <div className="flex items-center gap-4 text-sm text-slate-600">
          <span>{user.email}</span>
          <button className="rounded px-2 py-1 hover:bg-slate-100" onClick={async () => { await api.logout(); location.href = "/login"; }}>
            Log out
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-96 shrink-0 overflow-y-auto border-r border-slate-200">
          <DocumentsPanel docs={docs} onChange={refreshDocs} />
        </aside>
        <section className="min-w-0 flex-1">
          <ChatPanel docs={docs} />
        </section>
      </div>
    </main>
  );
}
