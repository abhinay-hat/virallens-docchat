"use client";

import { useEffect, useId, useRef, useState } from "react";
import { api, ApiError, type Citation, type Conversation, type Doc, type Message } from "@/lib/api";
import MessageView from "@/components/MessageView";
import SourceDrawer from "@/components/SourceDrawer";

const control = "rounded-md border border-slate-200 px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50";
const errorText = (error: unknown) => error instanceof ApiError ? error.message : "Something went wrong.";

export default function ChatPanel({ docs }: { docs: Doc[] }) {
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
    <section aria-label="Document chat" className="flex h-full min-h-0 flex-col bg-white text-sm text-slate-900">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-4">
        <label htmlFor={`${id}-conversation`}>Conversation</label>
        <select id={`${id}-conversation`} className={`${control} min-w-0 flex-1`} value={conversationId ?? ""} disabled={busy} onChange={(event) => void loadConversation(event.target.value)}>
          <option value="">New chat</option>
          {conversationId && !conversations.some((item) => item.id === conversationId) && <option value={conversationId}>Current chat</option>}
          {conversations.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <button type="button" className={control} disabled={busy} onClick={reset}>New chat</button>
        {conversationId && <button type="button" className={`${control} text-red-600`} disabled={busy} onClick={() => setConfirmDelete(true)}>Delete chat</button>}
        {confirmDelete && (
          <div className="flex w-full flex-wrap items-center gap-2">
            <span>Delete this chat? This cannot be undone.</span>
            <button type="button" className={`${control} text-red-600`} disabled={busy} onClick={() => void deleteChat()}>Confirm delete</button>
            <button type="button" className={control} disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        )}
      </div>
      <fieldset disabled={busy} className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
        <legend className="sr-only">Search in:</legend>
        <span aria-hidden="true" className="text-slate-600">Search in:</span>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} className="accent-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500" />
          All documents
        </label>
        {ready.map((doc) => (
          <label key={doc.id} className="flex items-center gap-2">
            <input type="checkbox" checked={!all && selectedIds.includes(doc.id)} onChange={(event) => {
              setAll(false);
              setSelected((previous) => event.target.checked ? [...previous, doc.id] : previous.filter((value) => value !== doc.id));
            }} className="accent-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500" />
            {doc.title}
          </label>
        ))}
      </fieldset>
      <div className="min-h-0 flex-1 overflow-y-auto p-4" aria-label="Messages" aria-busy={busy}>
        {messages.length === 0 && !busy && (
          ready.length === 0 ? <p className="text-slate-500">Upload a document on the left to start.</p> : (
            <div className="space-y-2">
              <p className="text-slate-600">Try asking:</p>
              {suggestions.map(({ doc, text }, index) => (
                <button key={`${doc.id}-${index}`} type="button" className={`${control} block text-left`} onClick={() => void ask(text)}>
                  <span className="text-slate-500">{doc.title}: </span>{text}
                </button>
              ))}
            </div>
          )
        )}
        <div className="space-y-4">
          {messages.map((message) => <MessageView key={message.id} message={message} onOpenSource={setOpenCitation} />)}
        </div>
        {searching && <p role="status" className="mt-4 text-slate-500">Searching your documents…</p>}
        {busy && !searching && messages.length === 0 && <p role="status" className="text-slate-500">Loading…</p>}
        {notice && <p role="status" className="mt-3 text-amber-700">{notice}</p>}
        {error && <p role="alert" className="mt-3 text-red-600">{error}</p>}
        <div ref={bottom} />
      </div>
      <form className="space-y-2 border-t border-slate-200 p-4" onSubmit={(event) => { event.preventDefault(); void ask(question); }}>
        <label htmlFor={`${id}-question`} className="block">Question</label>
        <textarea id={`${id}-question`} rows={2} maxLength={2000} value={question} disabled={busy} className={`${control} w-full resize-y`} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }} aria-describedby={question.length > 1800 ? `${id}-count` : undefined} />
        <div className="flex items-center justify-end gap-3">
          {question.length > 1800 && <span id={`${id}-count`} className="text-xs text-slate-500">{question.length}/2000</span>}
          <button type="submit" disabled={busy || !question.trim()} className="rounded-md bg-indigo-600 px-4 py-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50">Send</button>
        </div>
        <p className="text-xs text-slate-500">Answers come only from your documents. If they don&apos;t contain the answer, docchat says so.</p>
      </form>
      <SourceDrawer citation={openCitation} onClose={() => setOpenCitation(null)} />
    </section>
  );
}
