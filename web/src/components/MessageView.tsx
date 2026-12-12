"use client";

import type { ReactNode } from "react";
import type { Citation, Message } from "@/lib/api";

type Props = {
  message: Message;
  onOpenSource: (c: Citation) => void;
};

const CHIP =
  "mx-0.5 inline-flex h-[1.15rem] min-w-[1.15rem] -translate-y-px items-center justify-center rounded-[5px] bg-accent-100 px-1 align-middle text-[11px] font-semibold tabular-nums text-accent-800 transition-colors hover:bg-accent-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500";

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
      className={`group flex w-full gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 ${
        citation.stale ? "border-dashed border-ink-300 bg-ink-50" : "border-ink-200 bg-white hover:border-ink-300 hover:shadow-[0_2px_8px_-4px_oklch(0.2_0.01_60/0.2)]"
      }`}
    >
      <span className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] text-[11px] font-semibold tabular-nums ${citation.stale ? "bg-ink-200 text-ink-600" : "bg-accent-100 text-accent-800"}`}>
        {citation.n}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-ink-900">
          {citation.docTitle}
          <span className="font-normal text-ink-500">
            {" "}· v{citation.versionNo}
            {citation.page !== null && ` · page ${citation.page}`}
          </span>
        </span>
        {citation.stale ? (
          <span className="mt-0.5 block text-xs text-ink-500">Source replaced by a newer version or deleted</span>
        ) : (
          citation.quote && (
            <span className="mt-1 block line-clamp-2 font-serif text-[15px] leading-snug text-ink-800">
              <span className="mark">{citation.quote}</span>
            </span>
          )
        )}
      </span>
    </button>
  );
}

export default function MessageView({ message, onOpenSource }: Props) {
  if (message.role === "user") {
    return (
      <div className="fade-in flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink-900 px-4 py-2.5 text-[15px] leading-6 text-ink-50">
          {message.content}
        </div>
      </div>
    );
  }

  if (message.status === "refused") {
    return (
      <div className="fade-in max-w-[85%] rounded-lg border border-ink-200 bg-white px-4 py-3">
        <p className="whitespace-pre-wrap font-serif text-[17px] text-ink-900">{message.content}</p>
        <p className="mt-1 text-xs text-ink-500">The answer was not in your documents, so nothing was guessed.</p>
      </div>
    );
  }

  if (message.status === "removed") {
    return <p className="max-w-[85%] text-sm italic text-ink-500">{message.content}</p>;
  }

  const citations = [...message.citations].sort((a, b) => a.n - b.n);

  return (
    <div className="fade-in space-y-4">
      <div className="max-w-[68ch] whitespace-pre-wrap font-serif text-[17px] leading-[1.6] text-ink-950">
        {renderWithCitations(message.content, message.citations, onOpenSource)}
      </div>

      {citations.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium text-ink-500">Sources</p>
          <ul className="grid gap-2 sm:grid-cols-2">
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
