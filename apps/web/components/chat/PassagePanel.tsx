"use client";

import { useEffect, useRef } from "react";
import { placeOf } from "@/lib/citations";

export type Shown = {
  number?: number;
  document_id: string | null;
  document_name: string;
  document_kind: string;
  heading: string[];
  page_from: number | null;
  page_to: number | null;
  text: string;
};

/** The exact text behind a citation, beside the answer. On a phone it slides up from below. */
export function PassagePanel({ shown, onClose }: { shown: Shown; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);

  // Opening moves the keyboard here, and closing gives it back to the citation.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => before?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const close = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [onClose]);

  const page = shown.document_kind === "pdf" && shown.page_from;
  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={shown.number ? `Passage ${shown.number}` : "Passage"}
      className="passage"
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-medium break-words">{shown.document_name}</h2>
          {placeOf(shown) && <p className="text-sm break-words">{placeOf(shown)}</p>}
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-black/10"
        >
          <svg viewBox="0 0 16 16" aria-hidden className="size-4">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <blockquote className="passage-text">{shown.text}</blockquote>
      <p className="mt-5">
        {shown.document_id ? (
          <a
            href={`/api/documents/${shown.document_id}/file${page ? `#page=${page}` : ""}`}
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
          >
            {page ? `Open the PDF at page ${page}` : "Download the file"}
          </a>
        ) : (
          "This document has been deleted."
        )}
      </p>
    </aside>
  );
}
