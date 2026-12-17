"use client";

import { useState, type ReactNode } from "react";
import { Checkbox, Choices, Field, Select, TextArea } from "@/components/ui";
import type { SpaceSettings } from "@/lib/api";
import type { Topic } from "@/lib/settingsTopics";

const SCAN_LANGUAGES = {
  eng: "English", hin: "Hindi", mar: "Marathi", guj: "Gujarati", ben: "Bengali", tam: "Tamil",
  tel: "Telugu", kan: "Kannada", fra: "French", deu: "German", spa: "Spanish", por: "Portuguese",
  ita: "Italian",
};
const KEYWORD_LANGUAGES = {
  english: "English", hindi: "Hindi", tamil: "Tamil", french: "French", german: "German",
  spanish: "Spanish", portuguese: "Portuguese", italian: "Italian",
  simple: "Another, or a mix (exact words only)",
};

/** One topic. The others are only hidden, so that saving always sends every setting. */
export function TopicSection({ id, open, children }: { id: Topic; open: Topic; children: ReactNode }) {
  return (
    <section data-topic={id} hidden={id !== open}>
      {children}
    </section>
  );
}

const art = (children: ReactNode) => (
  <svg viewBox="0 0 120 56" className="w-full fill-none stroke-current" strokeWidth="2.5" strokeLinecap="round">
    {children}
  </svg>
);
const dot = (x: number, y: number) => <circle key={`${x} ${y}`} cx={x} cy={y} r="4.5" className="fill-current" />;
const lines = (...widths: number[]) =>
  art(widths.map((width, i) => <path key={i} d={`M12 ${28 + (i - (widths.length - 1) / 2) * 9}h${width}`} />));

type Props = { settings: SpaceSettings; open: Topic; errorFor: (field: string) => string | undefined };

/** Every control is named after its setting. lib/spaceForm.ts reads them back. */
export function SettingsFields({ settings, open, errorFor }: Props) {
  const { search, deep, answers, documents, media } = settings as Required<SpaceSettings>;
  const [share, setShare] = useState(search.keyword_share!);
  const number = (name: string, value: number | undefined, min: number, max: number) => ({
    name,
    type: "number",
    inputMode: "numeric" as const,
    min,
    max,
    defaultValue: value,
    error: errorFor(name),
  });

  return (
    <>
      <TopicSection id="search" open={open}>
        <Choices
          label="How to search"
          name="mode"
          defaultValue={search.mode}
          options={{
            auto: {
              title: "Auto",
              text: "Decides for each question.",
              art: art(<>{[[14, 28], [104, 14], [104, 42]].map(([x, y]) => dot(x!, y!))}<path d="M22 28h24L94 14M46 28l48 14" /></>),
            },
            quick: {
              title: "Quick",
              text: "One search. Fast and cheap.",
              art: art(<>{[[14, 28], [104, 28]].map(([x, y]) => dot(x!, y!))}<path d="M24 28h66m-9-8 9 8-9 8" /></>),
            },
            deep: {
              title: "Deep",
              text: "Several steps, for harder questions.",
              art: art(<>{[[14, 42], [38, 14], [62, 42], [84, 14], [104, 42]].map(([x, y]) => dot(x!, y!))}<path d="m18 37 16-18m8 0 16 18m8 0 14-18m8 0 13 18" /></>),
            },
          }}
        />
        <label className="mb-6 block">
          <span className="mb-1.5 block text-sm font-medium">Balance between meaning and exact words</span>
          <input
            type="range"
            name="keyword_share"
            min={0}
            max={100}
            step={10}
            value={share}
            aria-valuetext={`${100 - share}% meaning, ${share}% exact words`}
            onChange={(event) => setShare(Number(event.target.value))}
            className="h-11 w-full accent-sage"
          />
          <span className="flex justify-between text-sm text-muted">
            <span>{100 - share}% meaning</span>
            <span>{share}% exact words</span>
          </span>
        </label>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="Passages sent to the AI" hint="1 to 30." {...number("passages", search.passages, 1, 30)} />
          <Field
            label="Least relevance, in percent"
            hint="0 keeps every passage found."
            {...number("min_relevance", search.min_relevance, 0, 100)}
          />
        </div>
        <Checkbox
          label="Sort the passages again before answering"
          hint="Coming with Deep search. It doesn’t change anything yet."
          name="rerank"
          defaultChecked={search.rerank}
        />
        <h3 className="mt-8 mb-1 border-t border-line pt-7 text-lg font-medium">Deep search limits</h3>
        <p className="mb-5 text-muted">
          Deep search is still being built. Until then, every question uses Quick search.
        </p>
        <div className="grid gap-x-4 sm:grid-cols-3">
          <Field label="Steps" hint="1 to 20." {...number("max_steps", deep.max_steps, 1, 20)} />
          <Field label="Seconds" hint="10 to 300." {...number("time_limit", deep.time_limit, 10, 300)} />
          <Field label="Tokens" hint="5,000 to 500,000." {...number("token_limit", deep.token_limit, 5000, 500000)} />
        </div>
      </TopicSection>

      <TopicSection id="answers" open={open}>
        <Choices
          label="Length"
          name="style"
          defaultValue={answers.style}
          options={{
            short: { title: "Short", text: "A sentence or two.", art: lines(60) },
            balanced: { title: "Balanced", text: "A clear paragraph.", art: lines(96, 84, 48) },
            detailed: { title: "Detailed", text: "Everything relevant.", art: lines(96, 88, 96, 80, 60) },
          }}
        />
        <Checkbox
          label="Answer only from the documents"
          hint="If they don’t hold the answer, it says so instead of guessing."
          name="strict"
          defaultChecked={answers.strict}
        />
        <div className="mt-6 grid gap-x-6 md:grid-cols-2">
          <div>
            <Field
              label="Language (optional)"
              name="language"
              required={false}
              maxLength={40}
              defaultValue={answers.language}
              hint="Empty means the language of the question."
              error={errorFor("language")}
            />
            <Field
              label="Earlier messages to remember"
              hint="0 to 50. More costs more."
              {...number("history", answers.history, 0, 50)}
            />
          </div>
          <TextArea
            label="Instructions (optional)"
            name="instructions"
            rows={7}
            maxLength={4000}
            defaultValue={answers.instructions}
            hint="For example: explain terms simply, and use metric units."
            error={errorFor("instructions")}
          />
        </div>
      </TopicSection>

      <TopicSection id="documents" open={open}>
        <Select
          label="How to cut documents into passages"
          name="strategy"
          defaultValue={documents.strategy}
          options={{
            auto: "Auto: choose for each document",
            tree: "By table of contents, for long PDFs",
            section: "By heading",
            slide: "By slide",
            table: "By table rows",
            transcript: "By time, for recordings",
            visual: "By picture",
          }}
        />
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field
            label="Passage length, in tokens"
            hint="100 to 2,000. 500 tokens is roughly 375 English words."
            {...number("chunk_tokens", documents.chunk_tokens, 100, 2000)}
          />
          <Field
            label="Overlap, in tokens"
            hint="Repeated between neighbours, so nothing is cut in half."
            {...number("chunk_overlap", documents.chunk_overlap, 0, 1000)}
            // The API names the whole group when the overlap doesn't fit the length.
            error={errorFor("chunk_overlap") ?? errorFor("documents")}
          />
        </div>
        <Select
          label="Language for finding exact words"
          name="keyword_language"
          defaultValue={documents.keyword_language}
          options={KEYWORD_LANGUAGES}
        />
        <fieldset>
          <legend className="text-sm font-medium">Languages in scanned pages (up to 5)</legend>
          <div className="mt-1 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
            {Object.entries(SCAN_LANGUAGES).map(([code, name]) => (
              <Checkbox
                key={code}
                label={name}
                name="scan_languages"
                value={code}
                defaultChecked={documents.scan_languages!.some((language) => language === code)}
              />
            ))}
          </div>
          {errorFor("scan_languages") && (
            <p role="alert" className="text-sm text-alert">
              Choose 1 to 5 languages.
            </p>
          )}
        </fieldset>
      </TopicSection>

      <TopicSection id="media" open={open}>
        <Checkbox
          label="Let the provider see images and video frames"
          hint="Off means pictures never leave your server. Only text read from them is used."
          name="send_images"
          defaultChecked={media.send_images}
        />
        <Checkbox
          label="Keep the original files"
          hint="Needed to open a source at the right page or moment."
          name="keep_originals"
          defaultChecked={media.keep_originals}
        />
        <div className="mt-5 sm:w-1/2">
          <Field label="Most frames taken from one video" hint="1 to 300." {...number("max_frames", media.max_frames, 1, 300)} />
        </div>
      </TopicSection>
    </>
  );
}
