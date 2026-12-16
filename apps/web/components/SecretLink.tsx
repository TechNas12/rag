"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import type { SecretLink as Link } from "@/lib/api";

export const when = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

/** A link the server shows only once. */
export function SecretLink({ link, label }: { link: Link; label: string }) {
  const [note, setNote] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setNote("Copied");
    } catch {
      setNote("Your browser blocked copying. Select the link and copy it.");
    }
  }

  return (
    <div className="my-5 rounded-2xl bg-black/40 p-5">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">{label}</span>
        <input
          readOnly
          value={link.url}
          onFocus={(event) => event.currentTarget.select()}
          className="h-12 w-full rounded-lg border border-edge bg-ground px-3.5"
        />
      </label>
      <p className="my-4 text-sm text-muted">
        Copy it now, because it won’t be shown again. It works once, until {when(link.expires_at)}.
      </p>
      <Button onClick={copy}>Copy link</Button>
      <span role="status" className="ml-4">
        {note}
      </span>
    </div>
  );
}
