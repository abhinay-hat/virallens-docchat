"use client";

import { useEffect, useId, useRef, useState } from "react";
import { api, ApiError, type Citation, type Conversation, type Doc, type Message } from "@/lib/api";
import MessageView from "@/components/MessageView";
import SourceDrawer from "@/components/SourceDrawer";

const control = "rounded-md border border-ink-200 bg-white px-3 py-2 text-ink-800 hover:border-ink-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50";
const pill = (on: boolean) =>
  `inline-flex cursor-pointer items-center rounded-full border px-3 py-1 text-[13px] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-500 ${
    on ? "border-accent-600 bg-accent-50 text-accent-800" : "border-ink-200 bg-white text-ink-600 hover:border-ink-300 hover:text-ink-900"
  }`;
const errorText = (error: unknown) => error instanceof ApiError ? error.message : "Something went wrong.";

export default function ChatPanel({ docs, onOpenDocuments }: { docs: Doc[]; onOpenDocuments?: () => void }) {
  const id = useId();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [all, setAll] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [openCitation, setOpenCitation] = useState<Citation | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const requestRunning = useRef(false);
  const ready = docs.filter((doc) => doc.current?.status === "ready");
  const selectedIds = selected.filter((docId) => ready.some((doc) => doc.id === docId));
  const suggestions = ready.flatMap((doc) =>
    (doc.current?.suggestedQuestions ?? []).map((text) => ({ doc, text })),
  ).slice(0, 6);

  useEffect(() => {
    let active = true;
    api.listConversations().then(({ conversations }) => {
      if (active) setConversations(conversations);
    }).catch((error: unknown) => {
      if (active) setError(errorText(error));
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, searching]);

  function reset() {
    setConversationId(undefined);
    setMessages([]);
    setQuestion("");
    setError(null);
    setNotice(null);
    setConfirmDelete(false);
    setOpenCitation(null);
  }

  async function loadConversation(value: string) {
    if (requestRunning.current) return;
    if (!value) { reset(); return; }
    requestRunning.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await api.getConversation(value);
      reset();
      setConversationId(result.conversation.id);
      setMessages(result.messages);
    } catch (error) {
      setError(errorText(error));
    } finally {
      requestRunning.current = false;
      setBusy(false);
    }
  }

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 2000 || requestRunning.current) return;
    requestRunning.current = true;
    setBusy(true);
    setSearching(true);
    setError(null);
    setNotice(null);
    setConfirmDelete(false);
    setQuestion("");
    const optimistic: Message = {
      id: crypto.randomUUID(), role: "user", content: trimmed,
      status: "answered", citations: [], createdAt: new Date().toISOString(),
    };
    setMessages((previous) => [...previous, optimistic]);
    try {
      const result = await api.ask(trimmed, conversationId, all ? undefined : selectedIds);
      setMessages((previous) => [...previous, result.message]);
      setConversationId(result.conversationId);
      setNotice(result.notice ?? null);
    } catch (error) {
      setError(errorText(error));
      setQuestion(text);
      setMessages((previous) => previous.filter((message) => message.id !== optimistic.id));
      setSearching(false);
      requestRunning.current = false;
      setBusy(false);
      return;
    }
    setSearching(false);
    // ponytail: refresh separately so a list failure never rolls back a saved answer.
    try {
      const result = await api.listConversations();
      setConversations(result.conversations);
    } catch (error) {
      setError(errorText(error));
    } finally {
      requestRunning.current = false;
      setBusy(false);
    }
  }

  async function deleteChat() {
    if (!conversationId || requestRunning.current) return;
    requestRunning.current = true;
    setBusy(true);
    setError(null);
    try {
      await api.deleteConversation(conversationId);
      setConversations((previous) => previous.filter((item) => item.id !== conversationId));
      reset();
    } catch (error) {
      setError(errorText(error));
    } finally {
      requestRunning.current = false;
      setBusy(false);
    }
  }

  return (
    <section aria-label="Document chat" className="flex h-full min-h-0 flex-col text-sm text-ink-900">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 px-4 py-3 md:px-6">
        <label htmlFor={`${id}-conversation`} className="sr-only">Conversation</label>
        <select id={`${id}-conversation`} className={`${control} min-w-0 flex-1 py-1.5 md:max-w-sm`} value={conversationId ?? ""} disabled={busy} onChange={(event) => void loadConversation(event.target.value)}>
          <option value="">New chat</option>
          {conversationId && !conversations.some((item) => item.id === conversationId) && <option value={conversationId}>Current chat</option>}
          {conversations.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <button type="button" className={`${control} py-1.5`} disabled={busy} onClick={reset}>New chat</button>
        {conversationId && <button type="button" className="rounded-md px-3 py-1.5 text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete chat</button>}
        {confirmDelete && (
          <div className="fade-in flex w-full flex-wrap items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2">
            <span className="text-ink-800">Delete this chat? This cannot be undone.</span>
            <span className="flex-1" />
            <button type="button" className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white hover:bg-red-800 disabled:opacity-50" disabled={busy} onClick={() => void deleteChat()}>Delete chat</button>
            <button type="button" className={`${control} py-1.5`} disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        )}
      </div>
      {ready.length > 0 && (
        <fieldset disabled={busy} className="flex items-center gap-2 overflow-x-auto border-b border-ink-200 px-4 py-2.5 md:flex-wrap md:px-6">
          <legend className="sr-only">Search in:</legend>
          <span aria-hidden="true" className="shrink-0 text-[13px] text-ink-500">Search in</span>
          <label className={`${pill(all)} shrink-0`}>
            <input type="checkbox" className="sr-only" checked={all} onChange={(event) => setAll(event.target.checked)} />
            All documents
          </label>
          {ready.map((doc) => {
            const on = !all && selectedIds.includes(doc.id);
            return (
              <label key={doc.id} className={`${pill(on)} shrink-0`}>
                <input type="checkbox" className="sr-only" checked={on} onChange={(event) => {
                  setAll(false);
                  setSelected((previous) => event.target.checked ? [...previous, doc.id] : previous.filter((value) => value !== doc.id));
                }} />
                {doc.title}
              </label>
            );
          })}
        </fieldset>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto" aria-label="Messages" aria-busy={busy}>
        <div className="mx-auto max-w-3xl px-4 py-6 md:px-6 md:py-8">
          {messages.length === 0 && !busy && (
            ready.length === 0 ? (
              <div className="fade-in pt-8 md:pt-16">
                <h2 className="font-serif text-3xl font-medium tracking-[-0.02em] text-ink-950 text-balance md:text-4xl">
                  Ask your documents. <span className="mark px-0">Every answer shows its page.</span>
                </h2>
                <p className="mt-3 max-w-prose text-[15px] leading-relaxed text-ink-600">
                  Upload a contract, policy or report. docchat answers only from what is in it, and says so when the answer is not there.
                </p>
                {onOpenDocuments && (
                  <button type="button" onClick={onOpenDocuments} className="mt-6 rounded-md bg-accent-700 px-4 py-2 font-medium text-white hover:bg-accent-800 md:hidden">
                    Upload a document
                  </button>
                )}
              </div>
            ) : (
              <div className="fade-in">
                <h2 className="font-serif text-3xl font-medium tracking-[-0.02em] text-ink-950 md:text-4xl">What do you want to find?</h2>
                <p className="mt-2 text-[15px] text-ink-600">
                  {ready.length} document{ready.length === 1 ? "" : "s"} ready. Try one of these, or type your own below.
                </p>
                <ul className="mt-6 divide-y divide-ink-200 border-y border-ink-200">
                  {suggestions.map(({ doc, text }, index) => (
                    <li key={`${doc.id}-${index}`}>
                      <button type="button" className="group flex w-full flex-col gap-0.5 py-3 text-left sm:flex-row sm:items-baseline sm:gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500" onClick={() => void ask(text)}>
                        <span className="shrink-0 truncate text-xs text-ink-500 sm:w-24">{doc.title}</span>
                        <span className="flex-1 text-[15px] text-ink-800 group-hover:text-ink-950">{text}</span>
                        <svg aria-hidden="true" viewBox="0 0 16 16" className="hidden size-4 shrink-0 self-center text-ink-400 sm:block transition-transform group-hover:translate-x-0.5 group-hover:text-accent-700" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          )}
          <div className="space-y-8">
            {messages.map((message) => <MessageView key={message.id} message={message} onOpenSource={setOpenCitation} />)}
          </div>
          {searching && (
            <p role="status" className="mt-8 flex items-center gap-2 text-ink-500">
              <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-accent-600" />
              Searching your documents…
            </p>
          )}
          {busy && !searching && messages.length === 0 && <p role="status" className="text-ink-500">Loading…</p>}
          {notice && <p role="status" className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-amber-800">{notice}</p>}
          {error && <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-red-700">{error}</p>}
          <div ref={bottom} />
        </div>
      </div>
      <form className="border-t border-ink-200 px-4 pb-4 pt-3 md:px-6" onSubmit={(event) => { event.preventDefault(); void ask(question); }}>
        <div className="mx-auto max-w-3xl">
          <label htmlFor={`${id}-question`} className="sr-only">Question</label>
          <div className="flex items-end gap-2 rounded-xl border border-ink-200 bg-white p-2 shadow-[0_1px_2px_oklch(0.2_0.01_60/0.06),0_4px_16px_-8px_oklch(0.2_0.01_60/0.12)] focus-within:border-accent-600">
            <textarea id={`${id}-question`} rows={1} maxLength={2000} value={question} disabled={busy}
              placeholder={ready.length ? "Ask a question about your documents" : "Upload a document first"}
              className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] leading-6 text-ink-900 focus:outline-none field-sizing-content"
              onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }} aria-describedby={`${id}-hint${question.length > 1800 ? ` ${id}-count` : ""}`} />
            <button type="submit" disabled={busy || !question.trim()} className="h-10 shrink-0 rounded-lg bg-accent-700 px-4 font-medium text-white transition-colors hover:bg-accent-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 disabled:bg-ink-200 disabled:text-ink-500">Ask</button>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-ink-500">
            <p id={`${id}-hint`}>Answers come only from your documents. If they don&apos;t contain the answer, docchat says so.</p>
            {question.length > 1800 && <span id={`${id}-count`} className="shrink-0 tabular-nums">{question.length}/2000</span>}
          </div>
        </div>
      </form>
      <SourceDrawer citation={openCitation} onClose={() => setOpenCitation(null)} />
    </section>
  );
}
