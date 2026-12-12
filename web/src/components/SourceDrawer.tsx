"use client";

import { useEffect } from "react";
import { api, type Citation } from "@/lib/api";

type Props = {
  citation: Citation | null;
  onClose: () => void;
};

export default function SourceDrawer({ citation, onClose }: Props) {
  useEffect(() => {
    if (!citation) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [citation, onClose]);

  if (!citation) return null;

  function openDocument() {
    if (!citation || !citation.documentId) return;
    window.open(api.fileUrl(citation.documentId, citation.page), "_blank", "noopener");
  }

  return (
    <>
      <div aria-hidden="true" className="fade-in fixed inset-0 z-20 bg-ink-950/20" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="false"
        aria-label={`Source: ${citation.docTitle}`}
        className="drawer-in fixed inset-y-0 right-0 z-30 flex w-[30rem] max-w-full flex-col border-l border-ink-200 bg-paper shadow-[-16px_0_48px_-24px_oklch(0.2_0.01_60/0.35)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-ink-200 px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-500">Source {citation.n}</p>
            <h2 className="mt-0.5 truncate font-serif text-xl font-medium text-ink-950">{citation.docTitle}</h2>
            <p className="mt-0.5 text-xs text-ink-500">
              Version {citation.versionNo}
              {citation.page !== null && ` · Page ${citation.page}`}
              {citation.stale && " · replaced or deleted"}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close source"
            onClick={onClose}
            className="-mr-1 rounded-md p-1.5 text-ink-500 hover:bg-ink-100 hover:text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-6">
          <p className="mb-3 text-xs font-medium text-ink-500">Exact text the answer relied on</p>
          {citation.quote ? (
            <blockquote className="whitespace-pre-wrap font-serif text-xl leading-[1.55] text-ink-950">
              <span className="mark mark-sweep">{citation.quote}</span>
            </blockquote>
          ) : (
            <p className="text-ink-500">Quote not available</p>
          )}
        </div>

        {citation.documentId && !citation.stale && (
          <div className="border-t border-ink-200 px-5 py-4">
            <button
              type="button"
              onClick={openDocument}
              className="w-full rounded-md bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2"
            >
              {citation.page !== null ? `Open document at page ${citation.page}` : "Open document"}
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
