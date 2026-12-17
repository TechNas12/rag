"use client";

import { useState, type ReactNode } from "react";
import type { Step } from "@/lib/api";
import { placeOf } from "@/lib/citations";
import { detailOf, fateOf, type Considered } from "@/lib/steps";

const FIRST = 8;
const MODES = { auto: "Auto", quick: "Quick", deep: "Deep" };
const many = (count: number, one: string) => `${count.toLocaleString()} ${count === 1 ? one : `${one}s`}`;

type Props = { steps: Step[]; live: boolean; onOpen: (passageId: string) => void };

/** The recorded steps behind an answer. Nothing here is the model describing itself. */
export function HowFound({ steps, live, onOpen }: Props) {
  const [open, setOpen] = useState<boolean | null>(null); // null: open while live, closed after
  if (steps.length === 0) return null;

  const understood = detailOf(steps, "understood");
  const mode = detailOf(steps, "mode");
  const searched = detailOf(steps, "searched");
  const considered = detailOf(steps, "considered")?.passages ?? [];
  const sent = detailOf(steps, "sent");
  const checked = detailOf(steps, "checked");
  const seconds = steps.reduce((sum, step) => sum + step.took_ms, 0) / 1000;
  const used = new Set(considered.filter((one) => one.number).map((one) => one.document_name)).size;
  const shown = open ?? live;

  return (
    <section className="mt-5 rounded-2xl border border-line bg-black/30">
      <h3>
        <button
          type="button"
          aria-expanded={shown}
          onClick={() => setOpen(!shown)}
          className="flex min-h-12 w-full flex-wrap items-center gap-x-3 rounded-2xl px-5 py-2 text-left"
        >
          <svg viewBox="0 0 12 12" aria-hidden className={`size-3 transition-transform ${shown ? "rotate-90" : ""}`}>
            <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <span className="font-medium">How this answer was found</span>
          <span className="text-sm text-muted">
            {live ? "Working on it" : `${seconds.toFixed(1)} s, from ${many(used, "document")}`}
          </span>
        </button>
      </h3>
      {shown && (
        <ol className="px-5 pb-5">
          {understood && (
            <Item title="Understood as">
              <p className="text-soft">“{understood.question}”</p>
              {understood.problem && (
                <p className="text-sm text-muted">
                  Searched for the question as you typed it. {understood.problem}
                </p>
              )}
            </Item>
          )}
          {mode && (
            <Item title="Search mode">
              <p className="text-soft">
                Quick
                {mode.chosen !== mode.used &&
                  `. This space is set to ${MODES[mode.chosen]}, which will also use Deep search once it’s built.`}
              </p>
            </Item>
          )}
          {searched && (
            <Item title="Searched">
              <p className="text-soft">
                {searched.meaning.toLocaleString()} found by meaning, {searched.keyword.toLocaleString()} by
                keyword, {many(searched.merged, "passage")} in all
              </p>
            </Item>
          )}
          {considered.length > 0 && (
            <Item title="Considered">
              <Passages passages={considered} cited={checked?.cited ?? null} onOpen={onOpen} />
            </Item>
          )}
          {sent && (
            <Item title="Sent to your provider">
              <p className="break-words text-soft">
                {many(sent.passages, "passage")}, about {sent.tokens.toLocaleString()} tokens, to {sent.model} at{" "}
                {sent.host}
              </p>
            </Item>
          )}
          {checked && (
            <Item title="Checked" last>
              <p className="text-soft">
                {checked.cited.length > 0
                  ? "Every citation points to a passage that was sent"
                  : "The answer cites no passage"}
                {checked.removed.length > 0 &&
                  `. Took out ${checked.removed.map((n) => `[${n}]`).join(", ")}, which pointed to nothing`}
              </p>
              {checked.usage?.completion_tokens !== undefined && (
                <p className="text-sm text-muted">
                  The provider counted {(checked.usage.prompt_tokens ?? 0).toLocaleString()} tokens in and{" "}
                  {checked.usage.completion_tokens.toLocaleString()} out.
                </p>
              )}
            </Item>
          )}
          {live && !checked && (
            <li role="status" className="relative pl-7 text-muted">
              <span aria-hidden className="absolute top-1.5 left-0 size-3 rounded-full bg-sage motion-safe:animate-pulse" />
              {sent ? "Writing" : searched ? "Choosing passages" : "Searching"}
            </li>
          )}
        </ol>
      )}
    </section>
  );
}

function Passages({
  passages,
  cited,
  onOpen,
}: {
  passages: Considered[];
  cited: number[] | null;
  onOpen: (passageId: string) => void;
}) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="-mx-2">
        {(all ? passages : passages.slice(0, FIRST)).map((one) => {
          const used = one.number !== null && (cited === null || cited.includes(one.number));
          return (
            <li key={one.passage_id}>
              <button
                type="button"
                onClick={() => onOpen(one.passage_id)}
                className="flex w-full gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/5"
              >
                <span aria-hidden className={`mt-2 size-2.5 shrink-0 rounded-full border border-sage ${used ? "bg-sage" : ""}`} />
                <span className="min-w-0">
                  <span className="block break-words">
                    {one.document_name}
                    {placeOf(one) && <span className="text-muted">, {placeOf(one)}</span>}
                  </span>
                  <span className="block text-sm text-muted">{fateOf(one, cited)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {passages.length > FIRST && (
        <button type="button" onClick={() => setAll(!all)} className="text-link min-h-11 text-sm">
          {all ? "Show fewer" : `Show all ${passages.length}`}
        </button>
      )}
    </>
  );
}

function Item({ title, children, last }: { title: string; children: ReactNode; last?: boolean }) {
  return (
    <li className="relative pb-5 pl-7 last:pb-0">
      {!last && <span aria-hidden className="thread top-5 bottom-0 left-[5px] w-0.5" />}
      <span aria-hidden className="absolute top-1.5 left-0 size-3 rounded-full border-2 border-sage bg-ground" />
      <h4 className="font-medium">{title}</h4>
      {children}
    </li>
  );
}
