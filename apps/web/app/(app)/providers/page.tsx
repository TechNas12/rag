"use client";

import { useState, type FormEvent } from "react";
import { ProviderCard, secret } from "@/components/ProviderCard";
import { Button, Field, FormError, Select } from "@/components/ui";
import { post, type Connection } from "@/lib/api";
import { PRESETS, type Preset } from "@/lib/providers";
import { useLoaded } from "@/lib/useLoaded";
import { useSubmit } from "@/lib/useSubmit";

export default function ProvidersPage() {
  const { data: connections, setData, problem } = useLoaded<Connection[]>("/connections");
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState("");
  const empty = connections?.length === 0;

  return (
    <>
      <title>AI providers | Sourcebook</title>
      <h1 className="mb-4 text-4xl sm:text-5xl">AI providers</h1>
      <p className="mb-10 max-w-[60ch] text-lg text-soft">
        Answers come from a provider you choose, paid through your own account there. Keys are encrypted on
        this server, and after saving only the last 4 characters are ever shown.
      </p>
      <FormError>{problem}</FormError>
      {connections && connections.length > 0 && (
        <ul className="mb-8 space-y-5">
          {connections.map((connection) => (
            <ProviderCard
              key={connection.id}
              connection={connection}
              startEditing={connection.id === added}
              onChange={(changed) =>
                setData((all) => all!.map((one) => (one.id === changed.id ? changed : one)))
              }
              onDelete={() => setData((all) => all!.filter((one) => one.id !== connection.id))}
            />
          ))}
        </ul>
      )}
      {connections &&
        (adding || empty ? (
          <AddForm
            onCancel={empty ? undefined : () => setAdding(false)}
            onAdded={(connection) => {
              setData([...connections, connection]);
              setAdded(connection.id);
              setAdding(false);
            }}
          />
        ) : (
          <Button quiet onClick={() => setAdding(true)}>Add a provider</Button>
        ))}
    </>
  );
}

function AddForm({ onAdded, onCancel }: { onAdded: (made: Connection) => void; onCancel?: () => void }) {
  const [preset, setPreset] = useState<Preset>("openrouter");
  const { sending, failure, submit } = useSubmit({ name_taken: "name", address_not_allowed: "base_url" });
  const custom = preset === "custom";

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    void submit(async () => onAdded(await post<Connection>("/connections", form)));
  }

  const errorFor = (field: string) => (failure?.field === field ? failure.message : undefined);
  return (
    <form method="post" onSubmit={add} className="panel max-w-[620px] p-6 sm:p-10">
      <h2 className="mb-6 text-2xl">Add a provider</h2>
      <FormError>{!failure?.field && failure?.message}</FormError>
      <Select
        label="Provider"
        name="preset"
        options={PRESETS}
        value={preset}
        onChange={(event) => setPreset(event.target.value as Preset)}
      />
      <Field
        key={preset}
        label="Name"
        name="name"
        maxLength={60}
        autoComplete="off"
        defaultValue={custom ? "" : PRESETS[preset]}
        error={errorFor("name")}
      />
      {custom && (
        <Field
          label="Address"
          name="base_url"
          type="url"
          placeholder="https://provider.example/v1"
          error={errorFor("base_url")}
        />
      )}
      <Field
        label={custom ? "Key (if it needs one)" : "Key"}
        name="api_key"
        hint="You’ll choose the models after saving."
        {...secret}
        required={!custom}
        error={errorFor("api_key")}
      />
      <div className="flex gap-3">
        <Button type="submit" disabled={sending}>
          {sending ? "Saving…" : "Save provider"}
        </Button>
        {onCancel && (
          <Button quiet disabled={sending} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
