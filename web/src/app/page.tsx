"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Doc, type User } from "@/lib/api";
import DocumentsPanel from "@/components/DocumentsPanel";
import ChatPanel from "@/components/ChatPanel";

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  // Phones show one panel at a time; md and up show both side by side.
  const [tab, setTab] = useState<"docs" | "chat">("chat");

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

  if (!user) return <main className="grid min-h-dvh place-items-center bg-paper text-ink-500">Loading…</main>;

  const readyCount = docs.filter(d => d.current?.status === "ready").length;
  const tabClass = (active: boolean) =>
    `flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
      active ? "bg-white text-ink-900 shadow-[0_1px_2px_oklch(0.2_0.01_60/0.12)]" : "text-ink-600 hover:text-ink-900"
    }`;

  return (
    <main className="flex h-dvh flex-col bg-paper text-ink-900">
      <header className="flex items-center justify-between gap-4 border-b border-ink-200 px-4 py-3 md:px-6">
        <h1 className="font-serif text-2xl font-medium tracking-[-0.02em] text-ink-950">
          doc<span className="mark px-0">chat</span>
        </h1>
        <div className="flex min-w-0 items-center gap-2 text-sm text-ink-600">
          <span className="hidden truncate sm:inline">{user.email}</span>
          <button
            className="rounded-md px-2.5 py-1.5 font-medium text-ink-700 hover:bg-ink-100 focus-visible:outline-2"
            onClick={async () => { await api.logout(); location.href = "/login"; }}
          >
            Log out
          </button>
        </div>
      </header>

      <div role="tablist" aria-label="Panels" className="mx-4 mt-3 flex gap-1 rounded-lg bg-ink-100 p-1 md:hidden">
        <button role="tab" aria-selected={tab === "docs"} className={tabClass(tab === "docs")} onClick={() => setTab("docs")}>
          Documents{docs.length > 0 && <span className="ml-1.5 tabular-nums text-ink-500">{docs.length}</span>}
        </button>
        <button role="tab" aria-selected={tab === "chat"} className={tabClass(tab === "chat")} onClick={() => setTab("chat")}>
          Ask{readyCount > 0 && <span className="ml-1.5 tabular-nums text-ink-500">{readyCount} ready</span>}
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <aside className={`${tab === "docs" ? "flex" : "hidden"} w-full flex-col overflow-y-auto md:flex md:w-[22rem] md:shrink-0 md:border-r md:border-ink-200 lg:w-96`}>
          <DocumentsPanel docs={docs} onChange={refreshDocs} />
        </aside>
        <section className={`${tab === "chat" ? "block" : "hidden"} min-w-0 flex-1 md:block`}>
          <ChatPanel docs={docs} onOpenDocuments={() => setTab("docs")} />
        </section>
      </div>
    </main>
  );
}
