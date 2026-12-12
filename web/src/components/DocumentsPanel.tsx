"use client";

import { useMemo, useRef, useState } from "react";
import { api, ApiError, type Doc, type Version } from "@/lib/api";

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function displayVersion(doc: Doc): Version | null {
  return doc.current ?? doc.pending;
}

type SameNamePrompt = { file: File; sameNameDocumentId: string; filename: string };

type SameNameChoice = "replace" | "keepBoth" | "cancel";

export default function DocumentsPanel({
  docs,
  onChange,
}: {
  docs: Doc[];
  onChange: () => Promise<void>;
}) {
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceDocIdRef = useRef<string | null>(null);
  const sameNameResolverRef = useRef<((choice: SameNameChoice) => void) | null>(null);

  const [dragOver, setDragOver] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [sameNamePrompt, setSameNamePrompt] = useState<SameNamePrompt | null>(null);
  const [expandedSummary, setExpandedSummary] = useState<Set<string>>(new Set());
  const [cardError, setCardError] = useState<{ docId: string; message: string } | null>(null);

  const sorted = useMemo(
    () => [...docs].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [docs],
  );

  const anyBusy = uploadBusy || actionBusyId !== null;

  function waitSameNameChoice(): Promise<SameNameChoice> {
    return new Promise((resolve) => {
      sameNameResolverRef.current = resolve;
    });
  }

  function resolveSameName(choice: SameNameChoice) {
    sameNameResolverRef.current?.(choice);
    sameNameResolverRef.current = null;
    setSameNamePrompt(null);
  }

  async function uploadOne(file: File): Promise<void> {
    setUploadError(null);
    try {
      await api.upload(file);
      await onChange();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const existingId = e.body.existingDocumentId;
        if (typeof existingId === "string") {
          setUploadNotice(`${file.name} is already uploaded.`);
          return;
        }
        const sameNameId = e.body.sameNameDocumentId;
        if (typeof sameNameId === "string") {
          setSameNamePrompt({ file, sameNameDocumentId: sameNameId, filename: file.name });
          const choice = await waitSameNameChoice();
          if (choice === "cancel") return;
          if (choice === "replace") {
            await api.uploadVersion(sameNameId, file);
            await onChange();
            return;
          }
          await api.upload(file, true);
          await onChange();
          return;
        }
      }
      const msg = e instanceof ApiError ? e.message : "Something went wrong.";
      setUploadError(`${file.name}: ${msg}`);
    }
  }

  async function runUploads(files: File[]) {
    if (files.length === 0) return;
    setUploadBusy(true);
    setUploadNotice(null);
    try {
      for (const file of files) {
        await uploadOne(file);
      }
    } finally {
      setUploadBusy(false);
    }
  }

  function onUploadInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const list = e.target.files;
    if (list) void runUploads(Array.from(list));
    e.target.value = "";
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    void runUploads(Array.from(e.dataTransfer.files));
  }

  async function onReplaceFile(e: React.ChangeEvent<HTMLInputElement>) {
    const docId = replaceDocIdRef.current;
    const file = e.target.files?.[0];
    e.target.value = "";
    replaceDocIdRef.current = null;
    if (!docId || !file) return;
    setActionBusyId(docId);
    setCardError(null);
    try {
      await api.uploadVersion(docId, file);
      await onChange();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Something went wrong.";
      setCardError({ docId, message: `${file.name}: ${msg}` });
    } finally {
      setActionBusyId(null);
    }
  }

  function startReplace(docId: string) {
    replaceDocIdRef.current = docId;
    replaceInputRef.current?.click();
  }

  async function onRetry(docId: string) {
    setActionBusyId(docId);
    setCardError(null);
    try {
      await api.retry(docId);
      await onChange();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Something went wrong.";
      setCardError({ docId, message: msg });
    } finally {
      setActionBusyId(null);
    }
  }

  async function onDeleteConfirm(doc: Doc) {
    setActionBusyId(doc.id);
    setCardError(null);
    try {
      const r = await api.deleteDocument(doc.id);
      setDeleteConfirmId(null);
      const text = `Deleted ${doc.title}. ${r.removed.messagesErased} answers removed.`;
      setDeleteNotice(text);
      window.setTimeout(() => setDeleteNotice(null), 4000);
      await onChange();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Something went wrong.";
      setCardError({ docId: doc.id, message: msg });
    } finally {
      setActionBusyId(null);
    }
  }

  function toggleSummary(docId: string) {
    setExpandedSummary((prev) => {
      const next = new Set(prev);
      if (next.has(docId)) next.delete(docId);
      else next.add(docId);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-4 p-4 md:p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="font-serif text-xl font-medium text-ink-950">Your documents</h2>
        {docs.length > 0 && <span className="text-xs tabular-nums text-ink-500">{docs.length}</span>}
      </div>

      <div
        className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
          dragOver ? "border-accent-600 bg-accent-50" : "border-ink-300 bg-white/60"
        }`}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setDragOver(false);
        }}
        onDrop={onDrop}
      >
        <p className="text-sm font-medium text-ink-800">Drop files here</p>
        <p className="mt-0.5 text-xs text-ink-500">PDF, DOCX, TXT or MD, up to 20 MB</p>
        
          <label htmlFor="doc-upload" className="sr-only">
            Choose documents to upload
          </label>
          <input
            id="doc-upload"
            ref={uploadInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md"
            className="hidden"
            disabled={anyBusy}
            onChange={onUploadInputChange}
          />
          <button
            type="button"
            className="mt-4 w-full rounded-md bg-accent-700 px-3 py-2 text-sm font-medium text-white hover:bg-accent-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
            disabled={anyBusy}
            onClick={() => uploadInputRef.current?.click()}
          >
            {uploadBusy ? "Uploading…" : "Choose files"}
          </button>
        
      </div>

      {uploadNotice && (
        <p className="text-sm text-ink-600" role="status">
          {uploadNotice}
        </p>
      )}
      {uploadError && (
        <p className="text-sm text-red-600" role="alert">
          {uploadError}
        </p>
      )}
      {deleteNotice && (
        <p className="text-sm text-ink-600" role="status">
          {deleteNotice}
        </p>
      )}

      {sameNamePrompt && (
        <div className="fade-in rounded-xl border border-ink-200 bg-white p-4">
          <p className="text-sm text-ink-900">
            A document named <span className="font-medium">{sameNamePrompt.filename}</span> already exists.
            Replace it with this new version?
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-md bg-accent-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
              disabled={uploadBusy}
              onClick={() => resolveSameName("replace")}
            >
              Replace
            </button>
            <button
              type="button"
              className="rounded-md border border-ink-200 px-3 py-1.5 text-sm text-ink-700 hover:bg-ink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
              disabled={uploadBusy}
              onClick={() => resolveSameName("keepBoth")}
            >
              Keep both
            </button>
            <button
              type="button"
              className="rounded-md px-3 py-1.5 text-sm text-ink-600 hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
              disabled={uploadBusy}
              onClick={() => resolveSameName("cancel")}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <input
        ref={replaceInputRef}
        type="file"
        accept=".pdf,.docx,.txt,.md"
        className="hidden"
        aria-label="Replace document with new file"
        disabled={anyBusy}
        onChange={(e) => void onReplaceFile(e)}
      />

      {sorted.length === 0 ? (
        <p className="text-sm leading-relaxed text-ink-500">No documents yet. Upload a contract, policy or report to start.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {sorted.map((doc) => (
            <DocCard
              key={doc.id}
              doc={doc}
              busy={actionBusyId === doc.id || anyBusy}
              deleteConfirm={deleteConfirmId === doc.id}
              errorMessage={cardError?.docId === doc.id ? cardError.message : null}
              summaryExpanded={expandedSummary.has(doc.id)}
              onToggleSummary={() => toggleSummary(doc.id)}
              onDeleteClick={() => setDeleteConfirmId(doc.id)}
              onDeleteCancel={() => setDeleteConfirmId(null)}
              onDeleteConfirm={() => void onDeleteConfirm(doc)}
              onReplace={() => startReplace(doc.id)}
              onRetry={() => void onRetry(doc.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function DocCard({
  doc,
  busy,
  deleteConfirm,
  errorMessage,
  summaryExpanded,
  onToggleSummary,
  onDeleteClick,
  onDeleteCancel,
  onDeleteConfirm,
  onReplace,
  onRetry,
}: {
  doc: Doc;
  busy: boolean;
  deleteConfirm: boolean;
  errorMessage: string | null;
  summaryExpanded: boolean;
  onToggleSummary: () => void;
  onDeleteClick: () => void;
  onDeleteCancel: () => void;
  onDeleteConfirm: () => void;
  onReplace: () => void;
  onRetry: () => void;
}) {
  const ver = displayVersion(doc);
  const showOpen = doc.current?.status === "ready";
  const pendingOnlyFailed = doc.current === null && doc.pending?.status === "failed";

  return (
    <li className="fade-in rounded-xl border border-ink-200 bg-white p-4 shadow-[0_1px_2px_oklch(0.2_0.01_60/0.05)]">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 truncate text-[15px] font-medium text-ink-950" title={doc.title}>{doc.title}</h3>
      </div>

      {ver && <VersionStatus version={ver} />}

      {doc.current?.warning && (
        <p className="mt-1 text-xs text-amber-700">{doc.current.warning}</p>
      )}

      {doc.pending && doc.current && (
        <PendingLine doc={doc} onRetry={onRetry} busy={busy} />
      )}

      {doc.current?.summary && (
        <div className="mt-2">
          <p className={`text-[13px] leading-relaxed text-ink-600 ${summaryExpanded ? "" : "line-clamp-3"}`}>
            {doc.current.summary}
          </p>
          <button
            type="button"
            className="mt-1 text-xs font-medium text-accent-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
            onClick={onToggleSummary}
          >
            {summaryExpanded ? "Less" : "More"}
          </button>
        </div>
      )}

      {errorMessage && (
        <p className="mt-2 text-sm text-red-600" role="alert">
          {errorMessage}
        </p>
      )}

      {deleteConfirm ? (
        <div className="fade-in mt-3 rounded-lg border border-red-200 bg-red-50 p-3">
          <p className="text-sm text-ink-900">
            Delete {doc.title}? This removes the file, its text and any answers that quoted it. This cannot be
            undone.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="rounded-md bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
              disabled={busy}
              onClick={onDeleteConfirm}
            >
              Delete
            </button>
            <button
              type="button"
              className="rounded-md px-3 py-1.5 text-sm text-ink-600 hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
              disabled={busy}
              onClick={onDeleteCancel}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-ink-100 pt-3 text-[13px]">
          {!pendingOnlyFailed && (
            <>
              <button
                type="button"
                className="font-medium text-accent-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
                disabled={busy}
                onClick={onReplace}
              >
                Replace with new version
              </button>
              {showOpen && (
                <button
                  type="button"
                  className="font-medium text-accent-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
                  disabled={busy}
                  onClick={() => window.open(api.fileUrl(doc.id), "_blank", "noopener,noreferrer")}
                >
                  Open
                </button>
              )}
            </>
          )}
          {pendingOnlyFailed && (
            <button
              type="button"
              className="font-medium text-accent-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
              disabled={busy}
              onClick={onRetry}
            >
              Retry
            </button>
          )}
          <button
            type="button"
            className="text-ink-500 underline-offset-2 hover:text-red-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
            disabled={busy}
            onClick={onDeleteClick}
          >
            Delete
          </button>
        </div>
      )}
    </li>
  );
}

function VersionStatus({ version }: { version: Version }) {
  if (version.status === "processing") {
    return (
      <div className="mt-2">
        <span className="text-xs tabular-nums text-ink-700">Reading the document… {version.progress}%</span>
        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-ink-200">
          <div
            className="h-full bg-accent-600 transition-[width] duration-500 ease-out"
            style={{ width: `${Math.min(100, Math.max(0, version.progress))}%` }}
          />
        </div>
      </div>
    );
  }

  if (version.status === "ready") {
    const pages =
      version.pageCount !== null ? `, ${version.pageCount} page${version.pageCount === 1 ? "" : "s"}` : "";
    return (
      <p className="mt-1 flex items-center gap-1.5 text-xs">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-accent-600" />
        <span className="font-medium text-accent-700">Ready</span>
        <span className="tabular-nums text-ink-500">
          {" "}
          v{version.versionNo}
          {pages}, {formatSize(version.sizeBytes)}
        </span>
      </p>
    );
  }

  if (version.status === "failed") {
    return (
      <p className="mt-1 text-sm">
        <span className="font-medium text-red-600">Failed</span>
        {version.error && <span className="text-ink-600">: {version.error}</span>}
      </p>
    );
  }

  return null;
}

function PendingLine({
  doc,
  onRetry,
  busy,
}: {
  doc: Doc;
  onRetry: () => void;
  busy: boolean;
}) {
  const pending = doc.pending;
  const current = doc.current;
  if (!pending || !current) return null;

  if (pending.status === "processing") {
    return (
      <p className="mt-2 text-xs text-ink-600">
        Updating to v{pending.versionNo}: Processing {pending.progress}%
      </p>
    );
  }

  if (pending.status === "failed") {
    return (
      <div className="mt-2 text-xs text-ink-600">
        <p>
          v{pending.versionNo} failed: {pending.error ?? "Unknown error"}. Still answering from v{current.versionNo}.
        </p>
        <button
          type="button"
          className="mt-1 font-medium text-accent-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50"
          disabled={busy}
          onClick={onRetry}
        >
          Retry
        </button>
      </div>
    );
  }

  return null;
}