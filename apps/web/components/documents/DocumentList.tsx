"use client";

import { useState } from "react";
import { Button, DeleteButton, iconLook } from "@/components/ui";
import { post, remove, type Document } from "@/lib/api";
import { ACCEPTED, uploadFile } from "@/lib/upload";
import { useSubmit } from "@/lib/useSubmit";
import { useWarnOnLeave } from "@/lib/useWarnOnLeave";

const size = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** What is happening to a document, in plain words. Only a ready one needs no second line. */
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

type ListProps = { spaceId: string; documents: Document[]; onChange: () => void };

export function DocumentList({ spaceId, documents, onChange }: ListProps) {
  return (
    <ul className="divide-y divide-line">
      {documents.map((one) => (
        <Row
          key={one.id}
          spaceId={spaceId}
          one={one}
          replaces={documents.find(({ id }) => id === one.replaces_id)}
          onChange={onChange}
        />
      ))}
    </ul>
  );
}

type RowProps = { spaceId: string; one: Document; replaces?: Document; onChange: () => void };

function Row({ spaceId, one, replaces, onChange }: RowProps) {
  const [open, setOpen] = useState(false);
  const [share, setShare] = useState<number | null>(null); // of a replacement being sent
  const [note, setNote] = useState("");
  const { sending, failure, submit } = useSubmit();
  useWarnOnLeave(share !== null);
  const wrong = one.status === "failed" || (one.status === "ready" && !one.searchable);
  const quiet = one.status === "ready" && one.searchable;

  const replace = (file: File) =>
    submit(async () => {
      setNote("");
      setShare(0);
      try {
        const sent = await uploadFile(spaceId, file, setShare, { replaces: one.id });
        if (sent.already_there) setNote(`Nothing replaced: ${file.name} is already here, as ${sent.document.name}.`);
        onChange();
      } finally {
        setShare(null);
      }
    });

  return (
    <li className="sheet-in py-1.5">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-3">
        <button
          type="button"
          aria-expanded={open}
          title={one.name}
          onClick={() => setOpen(!open)}
          className="flex min-h-11 min-w-0 grow basis-0 items-center gap-3 rounded-lg text-left"
        >
          <span aria-hidden className="kind" data-kind={one.kind}>
            {one.kind}
          </span>
          <span className="min-w-0 grow">
            <span className="block truncate font-medium">{one.name}</span>
            <span className={quiet ? "sr-only" : `block text-sm ${wrong ? "break-words text-alert" : "truncate text-muted"}`}>{statusOf(one)}</span>
            {replaces && (
              <span className="block truncate text-sm text-muted">Replaces {replaces.name} once it’s ready</span>
            )}
            {one.status === "working" && (
              <progress
                aria-hidden
                className="bar mt-2"
                {...(one.passages_total ? { value: one.passages_done, max: one.passages_total } : {})}
              />
            )}
          </span>
        </button>
        <label
          title="Replace"
          className={`${iconLook} has-focus-visible:outline-2 has-focus-visible:outline-sage has-disabled:opacity-60`}
        >
          <input
            type="file"
            aria-label={`Replace ${one.name}`}
            accept={ACCEPTED}
            disabled={sending}
            className="sr-only"
            onChange={({ target }) => {
              const file = target.files?.[0];
              if (file) void replace(file);
              target.value = ""; // so the same file can be chosen again
            }}
          />
          <svg viewBox="0 0 20 20" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.5 9a6.6 6.6 0 0 1 11.8-3.2L17 7.5M17 3.5v4h-4M16.5 11a6.6 6.6 0 0 1-11.8 3.2L3 12.5M3 16.5v-4h4" />
          </svg>
        </label>
        <DeleteButton
          icon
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
      {share !== null && (
        <div className="mt-3 pl-12 text-sm text-muted">
          Sending the new file, {Math.round(share * 100)}%
          <progress aria-label="Sending the new file" value={share} className="bar mt-1.5" />
        </div>
      )}
      {failure && (
        <p role="alert" className="mt-3 pl-12 text-sm text-alert">
          {failure.message}
        </p>
      )}
      <p role="status" className="mt-3 pl-12 text-sm text-soft empty:hidden">
        {note}
      </p>
      {open && (
        <div className="mt-2 mb-2 pl-12">
          <p className="text-sm break-words text-soft">{one.name}</p>
          {quiet && <p className="text-sm text-muted">{statusOf(one)}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-3">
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
          </div>
        </div>
      )}
    </li>
  );
}
