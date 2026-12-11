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
    <aside className="fixed inset-y-0 right-0 z-20 w-[28rem] max-w-full overflow-y-auto border-l border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{citation.docTitle}</h2>
          <p className="mt-1 text-xs text-slate-500">
            Version v{citation.versionNo}
            {citation.page !== null && ` · Page ${citation.page}`}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close source"
          onClick={onClose}
          className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          Close
        </button>
      </div>

      <div className="mt-4 rounded-md bg-yellow-100 px-3 py-2 text-sm text-slate-900">
        {citation.quote ? <p className="whitespace-pre-wrap">{citation.quote}</p> : <p className="text-slate-500">Quote not available</p>}
      </div>

      {citation.documentId && !citation.stale && (
        <button
          type="button"
          onClick={openDocument}
          className="mt-4 text-sm text-indigo-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          {citation.page !== null ? `Open document at page ${citation.page}` : "Open document"}
        </button>
      )}
    </aside>
  );
}
