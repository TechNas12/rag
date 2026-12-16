"use client";

import { useState } from "react";
import { Button, CopyButton, Field } from "@/components/ui";
import { ABILITIES, DEFAULTS, modelPrompt, PRESETS, type ModelField, type Preset } from "@/lib/providers";

type Models = Partial<Record<ModelField, string | null>>;

/** The models a provider starts with, as a list. They're saved with the rest of the form. */
export function DefaultModels({ preset, onChange }: { preset: Preset; onChange: () => void }) {
  return (
    <section aria-label="Models" className="mb-7 rounded-2xl border border-line bg-black/30 p-5">
      <h3 className="mb-4 font-medium">Models that will be used</h3>
      <dl className="mb-5 space-y-3">
        {ABILITIES.map(({ field, label }) => {
          const model = DEFAULTS[preset][field];
          return (
            <div key={field} className="sm:grid sm:grid-cols-[11rem_1fr] sm:gap-x-4">
              <dt className="text-muted">{label}</dt>
              <dd className={`min-w-0 break-words ${model ? "" : "text-muted"}`}>
                {model ?? "Not available here. Add another provider for this."}
                {model && <input type="hidden" name={field} value={model} />}
              </dd>
            </div>
          );
        })}
      </dl>
      <Button quiet onClick={onChange}>
        Use other models
      </Button>
    </section>
  );
}

/** Boxes for typing model names, with help for finding them. */
export function ModelFields({
  preset,
  start,
  errorFor,
}: {
  preset: Preset;
  start: Models;
  errorFor: (field: string) => string | undefined;
}) {
  const [models, setModels] = useState(start);
  const defaults = DEFAULTS[preset];
  const prompt = modelPrompt(preset === "custom" ? "my provider (I will tell you which one)" : PRESETS[preset]);
  return (
    <>
      <div className="mb-7 rounded-2xl border border-line bg-black/30 p-5">
        <p className="mb-4 text-soft">
          Not sure which names to type? Paste this prompt into any AI chat that can search the web. It asks
          for the right model for each job.
        </p>
        <CopyButton quiet text={prompt} blocked="Your browser blocked copying. Open the prompt below and copy it.">
          Copy prompt
        </CopyButton>
        <details className="mt-3">
          <summary className="min-h-11 cursor-pointer content-center text-sm text-muted hover:text-ink">
            Read the prompt
          </summary>
          <p className="text-sm whitespace-pre-line text-soft">{prompt}</p>
        </details>
      </div>
      {ABILITIES.map(({ field, label, hint }) => (
        <Field
          key={field}
          label={`${label} (optional)`}
          name={field}
          hint={hint}
          required={false}
          maxLength={200}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={models[field] ?? ""}
          onChange={({ target }) => setModels({ ...models, [field]: target.value })}
          error={errorFor(field)}
        />
      ))}
      {preset !== "custom" && (
        <Button quiet className="mb-7" onClick={() => setModels({ ...models, ...defaults })}>
          Fill in the default models
        </Button>
      )}
    </>
  );
}
