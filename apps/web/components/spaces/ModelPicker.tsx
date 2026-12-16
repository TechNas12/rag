"use client";

import Link from "next/link";
import { Field, Select } from "@/components/ui";
import type { Connection, SpaceModels } from "@/lib/api";
import type { ModelField } from "@/lib/providers";

type Role = keyof SpaceModels;

const ROLES: { role: Role; label: string; hint: string; field: ModelField }[] = [
  { role: "chat", label: "Answers", hint: "Reads the passages and writes the answer.", field: "chat_model" },
  {
    role: "helper",
    label: "Small jobs",
    hint: "Rewords questions and sorts passages. A cheaper model is fine.",
    field: "chat_model",
  },
  { role: "embedding", label: "Embedding", hint: "Finds passages by meaning.", field: "embedding_model" },
  { role: "transcription", label: "Transcription", hint: "Turns recordings into text.", field: "transcription_model" },
  { role: "vision", label: "Pictures", hint: "Describes images, if you allow it under Pictures and originals.", field: "vision_model" },
];

export function ModelPicker({
  connections,
  models,
  onChange,
}: {
  connections: Connection[];
  models: SpaceModels;
  onChange: (models: SpaceModels) => void;
}) {
  if (connections.length === 0) {
    return (
      <p>
        Add an{" "}
        <Link href="/providers" className="text-link">
          AI provider
        </Link>{" "}
        first. Then you can choose its models here.
      </p>
    );
  }
  const options = { "": "Not used", ...Object.fromEntries(connections.map(({ id, name }) => [id, name])) };
  const cards = ROLES.map(({ role, label, hint, field }) => {
    const choice = models[role];
    return (
      <fieldset key={role} className="rounded-2xl border border-line bg-black/25 px-5 pt-5">
        <legend className="float-left mb-4 w-full">
          <span className="block font-medium">{label}</span>
          <span className="block text-sm text-muted">{hint}</span>
        </legend>
        <div className="clear-both">
          <Select
            label="Provider"
            options={options}
            value={choice?.connection_id ?? ""}
            onChange={({ target }) => {
              const connection = connections.find(({ id }) => id === target.value);
              const next = connection && { connection_id: connection.id, model: connection[field] ?? "" };
              onChange({ ...models, [role]: next ?? null });
            }}
          />
          {choice && (
            <Field
              label="Model"
              value={choice.model}
              maxLength={200}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={({ target }) => onChange({ ...models, [role]: { ...choice, model: target.value } })}
            />
          )}
        </div>
      </fieldset>
    );
  });
  return <div className="grid gap-4 md:grid-cols-2">{cards}</div>;
}
