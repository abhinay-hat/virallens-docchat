"use client";

import type { ReactNode } from "react";
import type { Citation, Message } from "@/lib/api";

type Props = {
  message: Message;
  onOpenSource: (c: Citation) => void;
};

const CHIP =
  "inline-flex min-w-5 items-center justify-center rounded-md bg-indigo-50 px-1 align-baseline text-xs font-medium text-indigo-600 hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500";

function renderWithCitations(content: string, citations: Citation[], onOpenSource: (c: Citation) => void): ReactNode[] {
  const parts: ReactNode[] = [];
  const marker = /\[(\d+)\]/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = marker.exec(content)) !== null) {
    if (match.index > last) parts.push(content.slice(last, match.index));
    const n = Number(match[1]);
    const citation = citations.find(c => c.n === n);
    if (citation) {
      parts.push(
        <button
          key={`cite-${key}`}
          type="button"
          aria-label={citation.page ? `Source ${n}: ${citation.docTitle}, page ${citation.page}` : `Source ${n}: ${citation.docTitle}`}
          onClick={() => onOpenSource(citation)}
          className={CHIP}
        >
          {n}
        </button>,
      );
    }
    last = match.index + match[0].length;
    key += 1;
  }
  if (last < content.length) parts.push(content.slice(last));
  return parts;
}

function SourceCard({ citation, onOpenSource }: { citation: Citation; onOpenSource: (c: Citation) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpenSource(citation)}
      className={
        citation.stale
          ? "block w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          : "block w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      }
    >
      <span className="block text-sm text-slate-900">
        [{citation.n}] {citation.docTitle} · v{citation.versionNo}
        {citation.page !== null && ` · page ${citation.page}`}
      </span>
      {citation.stale ? (
        <span className="mt-1 block text-xs text-slate-500">Source replaced by a newer version or deleted</span>
      ) : (
        citation.quote && (
          <span className="mt-1 block line-clamp-3 text-sm italic text-slate-600">&ldquo;{citation.quote}&rdquo;</span>
        )
      )}
    </button>
  );
}

export default function MessageView({ message, onOpenSource }: Props) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-900">
          {message.content}
        </div>
      </div>
    );
  }

  if (message.status === "refused") {
    return (
      <div className="max-w-[85%] rounded-md bg-amber-50 px-3 py-2 text-sm text-slate-900">
        <p className="whitespace-pre-wrap">{message.content}</p>
        <p className="mt-1 text-xs text-slate-500">The answer was not in your documents, so nothing was guessed.</p>
      </div>
    );
  }

  if (message.status === "removed") {
    return <p className="max-w-[85%] text-sm italic text-slate-500">{message.content}</p>;
  }

  const citations = [...message.citations].sort((a, b) => a.n - b.n);

  return (
    <div className="max-w-[85%] space-y-2">
      <div className="whitespace-pre-wrap text-sm text-slate-900">
        {renderWithCitations(message.content, message.citations, onOpenSource)}
      </div>

      {citations.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500">Sources</p>
          <ul className="space-y-1">
            {citations.map(citation => (
              <li key={citation.n}>
                <SourceCard citation={citation} onOpenSource={onOpenSource} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
