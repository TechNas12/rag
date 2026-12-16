"use client";

import { useState } from "react";
import { Button, DeleteButton, FormError } from "@/components/ui";
import { post, remove, type Document } from "@/lib/api";
import { useSubmit } from "@/lib/useSubmit";

const size = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** What is happening to a document, in plain words. */
function statusOf(one: Document) {
  if (one.status === "failed") return one.problem ?? "This couldn’t be prepared.";
  if (one.status === "waiting") return one.problem ? `${one.problem} Trying again soon.` : "Waiting for its turn";
  if (one.status === "working") {
    return one.passages_total
      ? `Preparing, ${one.passages_done.toLocaleString()} of ${one.passages_total.toLocaleString()} passages`
      : "Reading";
  }
  if (!one.searchable) return "Can’t be searched with the new embedding model yet";
  return one.outdated ? "Ready, with earlier settings" : `Ready, ${size(one.size)}`;
}

export function DocumentList({ documents, onChange }: { documents: Document[]; onChange: () => void }) {
  return (
    <ul className="divide-y divide-line">
      {documents.map((one) => (
        <Row key={one.id} one={one} onChange={onChange} />
      ))}
    </ul>
  );
}

function Row({ one, onChange }: { one: Document; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const { sending, failure, submit } = useSubmit();
  const wrong = one.status === "failed" || (one.status === "ready" && !one.searchable);
  return (
    <li className="sheet-in py-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-4 rounded-lg text-left"
      >
        <span aria-hidden className="kind" data-kind={one.kind}>
          {one.kind}
        </span>
        <span className="min-w-0 grow">
          <span className="block font-medium break-words">{one.name}</span>
          <span className={`block text-sm ${wrong ? "text-alert" : "text-muted"}`}>{statusOf(one)}</span>
          {one.status === "working" && (
            <progress
              aria-hidden
              className="bar mt-2"
              {...(one.passages_total ? { value: one.passages_done, max: one.passages_total } : {})}
            />
          )}
        </span>
      </button>
      {open && (
        <div className="mt-3 flex flex-wrap gap-3 pl-14">
          <FormError>{failure?.message}</FormError>
          {one.status === "failed" && (
            <Button
              disabled={sending}
              onClick={() =>
                submit(async () => {
                  await post(`/documents/${one.id}/retry`);
                  onChange();
                })
              }
            >
              Try again
            </Button>
          )}
          <a
            href={`/api/documents/${one.id}/file`}
            target="_blank"
            rel="noopener"
            className="text-link inline-flex min-h-11 items-center"
          >
            {one.kind === "pdf" ? "Open" : "Download"}
          </a>
          <DeleteButton
            what={one.name}
            consequence="Answers that cite it keep their quotes."
            disabled={sending}
            onDelete={() =>
              submit(async () => {
                await remove(`/documents/${one.id}`);
                onChange();
              })
            }
          />
        </div>
      )}
    </li>
  );
}
