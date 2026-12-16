"use client";

import { useId, useState, type FormEvent } from "react";
import { Button, DeleteButton, Field, FormError } from "@/components/ui";
import { patch, post, remove, type CheckResult, type Connection } from "@/lib/api";
import { ABILITIES, checksFor, type Check } from "@/lib/providers";
import { useLoaded } from "@/lib/useLoaded";
import { useSubmit } from "@/lib/useSubmit";

/** Looks like a password field, but browsers won't fill in or save a password here. */
export const secret = {
  type: "text",
  autoComplete: "off",
  autoCapitalize: "off",
  spellCheck: false,
  className: "[-webkit-text-security:disc]",
} as const;

type Props = {
  connection: Connection;
  startEditing: boolean;
  onChange: (connection: Connection) => void;
  onDelete: () => void;
};

export function ProviderCard({ connection, startEditing, onChange, onDelete }: Props) {
  const [editing, setEditing] = useState(startEditing);
  const [running, setRunning] = useState<Check | null>(null);
  const { sending, failure, submit } = useSubmit();
  const wanted = checksFor(connection);

  const runChecks = () =>
    submit(async () => {
      let latest = connection;
      try {
        for (const check of wanted) {
          setRunning(check);
          const result = await post<CheckResult>(`/connections/${connection.id}/checks/${check}`);
          latest = { ...latest, checks: { ...latest.checks, [check]: result } };
          onChange(latest);
        }
      } finally {
        setRunning(null);
      }
    });

  return (
    <li className="panel p-6 sm:p-9">
      <h2 className="text-2xl break-words">{connection.name}</h2>
      <p className="mb-7 break-words text-muted">
        {new URL(connection.base_url).host}
        {connection.key_hint ? `, key ending in ${connection.key_hint}` : ", no key"}
      </p>
      <FormError>{failure?.message}</FormError>

      {editing ? (
        <EditForm
          connection={connection}
          onDone={(changed) => {
            if (changed) onChange(changed);
            setEditing(false);
          }}
        />
      ) : (
        <>
          <dl className="mb-7 grid gap-3 sm:grid-cols-2">
            {ABILITIES.map(({ field, label, checks }) => (
              <div
                key={field}
                className={`rounded-2xl border p-5 ${connection[field] ? "border-line bg-black/30" : "border-dashed border-line"}`}
              >
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="min-w-0">
                  <p className={`text-lg break-words ${connection[field] ? "" : "text-muted"}`}>
                    {connection[field] ?? "Not chosen"}
                  </p>
                  {connection[field] &&
                    checks.map((check) => (
                      <Result key={check} running={running === check} result={connection.checks[check]} />
                    ))}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-3">
            {wanted.length > 0 && (
              <Button disabled={sending} onClick={runChecks}>
                {running ? "Checking…" : "Check models"}
              </Button>
            )}
            <Button quiet disabled={sending} aria-label={`Edit ${connection.name}`} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <DeleteButton
              what={connection.name}
              consequence="Its key is removed from this server."
              disabled={sending}
              onDelete={() =>
                submit(async () => {
                  await remove(`/connections/${connection.id}`);
                  onDelete();
                })
              }
            />
          </div>
        </>
      )}
    </li>
  );
}

function Result({ running, result }: { running: boolean; result?: CheckResult }) {
  if (running) {
    return (
      <p className="mt-2 flex items-center gap-2.5 text-sm text-soft">
        <span aria-hidden className="size-4 rounded-full border-2 border-sage border-t-transparent motion-safe:animate-spin" />
        Checking…
      </p>
    );
  }
  if (!result) return null;
  return (
    <div className={`mt-2 flex gap-2.5 text-sm ${result.ok ? "text-sage" : "text-alert"}`}>
      <svg viewBox="0 0 16 16" aria-hidden className="mt-0.5 size-4 shrink-0">
        <circle cx="8" cy="8" r="8" fill="currentColor" />
        <path d={result.ok ? "M4.5 8.3 7 10.7l4.5-5" : "M5.5 5.5l5 5m0-5-5 5"} stroke="#0b0d0c" strokeWidth="1.8" fill="none" />
      </svg>
      <p className="min-w-0 break-words">
        {result.ok ? "Works" : "Failed"}: {result.message}
      </p>
    </div>
  );
}

function EditForm({ connection, onDone }: { connection: Connection; onDone: (changed?: Connection) => void }) {
  const list = useId();
  const models = useLoaded<{ models: string[] }>(`/connections/${connection.id}/models`);
  const { sending, failure, submit } = useSubmit({
    name_taken: "name",
    key_needed: "api_key",
    address_not_allowed: "base_url",
  });

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { api_key, ...form } = Object.fromEntries(new FormData(event.currentTarget));
    // An empty key box means "keep the saved key", so it isn't sent.
    const body = api_key ? { ...form, api_key } : form;
    void submit(async () => onDone(await patch<Connection>(`/connections/${connection.id}`, body)));
  }

  const errorFor = (field: string) => (failure?.field === field ? failure.message : undefined);
  return (
    <form method="post" onSubmit={save} className="max-w-[480px]">
      <FormError>{!failure?.field && failure?.message}</FormError>
      <datalist id={list}>
        {models.data?.models.map((model) => <option key={model} value={model} />)}
      </datalist>
      {models.problem && (
        <p role="status" className="mb-5 text-sm text-alert">
          Couldn’t list the provider’s models. {models.problem} You can still type a model’s name.
        </p>
      )}
      {ABILITIES.map(({ field, label, hint }) => (
        <Field
          key={field}
          label={`${label} (optional)`}
          name={field}
          hint={hint}
          list={list}
          required={false}
          maxLength={200}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          defaultValue={connection[field] ?? ""}
          error={errorFor(field)}
        />
      ))}
      <Field label="Name" name="name" maxLength={60} defaultValue={connection.name} error={errorFor("name")} />
      {connection.preset === "custom" && (
        <Field
          label="Address"
          name="base_url"
          type="url"
          defaultValue={connection.base_url}
          hint="Changing this means entering the key again."
          error={errorFor("base_url")}
        />
      )}
      <Field
        label="New key (optional)"
        name="api_key"
        hint="Leave this empty to keep the saved key."
        {...secret}
        required={false}
        error={errorFor("api_key")}
      />
      <div className="flex gap-3">
        <Button type="submit" disabled={sending}>
          {sending ? "Saving…" : "Save"}
        </Button>
        <Button quiet disabled={sending} onClick={() => onDone()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
