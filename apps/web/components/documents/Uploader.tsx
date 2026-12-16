"use client";

import { useEffect, useRef, useState } from "react";
import { uploadFile } from "@/lib/upload";

type Item = { key: number; name: string; share: number; problem?: string };

let lastKey = 0;

/** Takes files chosen here or dropped anywhere on the page, and sends them one after another. */
export function Uploader({ spaceId, onAdded }: { spaceId: string; onAdded: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const queue = useRef(Promise.resolve());
  const sending = items.some(({ problem }) => !problem);

  const change = (key: number, news: Partial<Item>) =>
    setItems((all) => all.map((item) => (item.key === key ? { ...item, ...news } : item)));

  async function send(key: number, file: File) {
    try {
      const { already_there, document } = await uploadFile(spaceId, file, (share) => change(key, { share }));
      setItems((all) => all.filter((item) => item.key !== key));
      setNote(already_there ? `${file.name} is already here, as ${document.name}.` : "");
      onAdded();
    } catch (error) {
      change(key, { problem: (error as Error).message });
    }
  }

  function add(files: FileList) {
    setNote("");
    for (const file of files) {
      const key = ++lastKey;
      setItems((all) => [...all, { key, name: file.name, share: 0 }]);
      queue.current = queue.current.then(() => send(key, file));
    }
  }

  const latest = useRef(add);
  useEffect(() => {
    latest.current = add;
  });
  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files");
    const drag = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const leave = (event: DragEvent) => event.relatedTarget === null && setOver(false);
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(false);
      latest.current(event.dataTransfer!.files);
    };
    addEventListener("dragover", drag);
    addEventListener("dragleave", leave);
    addEventListener("drop", drop);
    return () => {
      removeEventListener("dragover", drag);
      removeEventListener("dragleave", leave);
      removeEventListener("drop", drop);
    };
  }, []);

  useEffect(() => {
    if (!sending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [sending]);

  return (
    <div>
      <label
        className={`flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed px-5 py-7 text-center transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-sage ${
          over ? "border-sage bg-sage/15" : "border-edge/70 bg-black/25 hover:border-sage hover:bg-sage/5"
        }`}
      >
        <input
          type="file"
          multiple
          accept=".pdf,.docx,.md,.markdown,.txt,.html,.htm"
          className="sr-only"
          onChange={({ target }) => {
            if (target.files) add(target.files);
            target.value = ""; // so the same file can be chosen again
          }}
        />
        <span className="font-medium">{over ? "Drop them here" : "Add documents"}</span>
        <span className="mt-1 text-sm text-muted">Drop files anywhere, or choose them. PDF, Word, Markdown, text or HTML.</span>
      </label>
      <p role="status" className="mt-3 text-sm text-soft empty:hidden">
        {note}
      </p>
      {items.length > 0 && (
        <ul className="mt-4 space-y-3">
          {items.map(({ key, name, share, problem }) => (
            <li key={key} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words">{name}</span>
                {problem ? (
                  <button
                    type="button"
                    className="text-link min-h-11 shrink-0"
                    onClick={() => setItems((all) => all.filter((item) => item.key !== key))}
                  >
                    Dismiss
                  </button>
                ) : (
                  <span className="shrink-0 text-muted tabular-nums">{Math.round(share * 100)}%</span>
                )}
              </div>
              {problem ? (
                <p role="alert" className="text-alert">
                  {problem}
                </p>
              ) : (
                <progress aria-label={`Sending ${name}`} value={share} className="bar mt-1.5" />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
