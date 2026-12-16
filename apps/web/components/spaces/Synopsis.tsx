"use client";

import { useEffect, useState } from "react";
import { iconLook } from "@/components/ui";
import { api, post, type Document, type Synopsis as Saved } from "@/lib/api";

/** What the documents are about. It is saved, and written again only when they change. */
export function Synopsis({ spaceId, documents }: { spaceId: string; documents: Document[] }) {
  const path = `/spaces/${spaceId}/synopsis`;
  const [text, setText] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [problem, setProblem] = useState("");
  // Changes when a document becomes ready, starts being prepared or goes away.
  const state = documents.map(({ id, status }) => `${id} ${status}`).join();

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        let saved = await api<Saved>(path);
        if (current) setText(saved.text);
        if (saved.needs_writing && current) {
          setWriting(true);
          saved = await post<Saved>(path);
          if (current) setText(saved.text);
        }
        if (current) setProblem("");
      } catch (error) {
        if (current) setProblem((error as Error).message);
      } finally {
        if (current) setWriting(false);
      }
    })();
    return () => {
      current = false;
    };
  }, [path, state]);

  async function writeAgain() {
    setWriting(true);
    setProblem("");
    try {
      setText((await post<Saved>(`${path}?again=true`)).text);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setWriting(false);
    }
  }

  if (!text && !writing && !problem) return null;
  return (
    <section aria-busy={writing} className="panel px-6 py-8 sm:px-10">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 className="text-2xl">What’s in this space</h2>
        <button
          type="button"
          title="Write again"
          aria-label="Write the synopsis again"
          disabled={writing}
          onClick={writeAgain}
          className={iconLook}
        >
          <svg
            viewBox="0 0 20 20"
            aria-hidden
            className={`size-5 ${writing ? "motion-safe:animate-spin" : ""}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M16.5 10a6.5 6.5 0 1 1-1.9-4.6L16.5 7.3M16.5 3.5v3.8h-3.8" />
          </svg>
        </button>
      </div>
      {text && <p className="max-w-[72ch] text-lg leading-relaxed whitespace-pre-line text-soft">{text}</p>}
      <p role="status" className="mt-2 text-sm text-muted empty:hidden">
        {writing && (text ? "Updating it for your current documents" : "Reading your documents")}
      </p>
      {problem && (
        <p role="alert" className="mt-2 text-alert">
          The synopsis couldn’t be written. {problem}
        </p>
      )}
    </section>
  );
}
