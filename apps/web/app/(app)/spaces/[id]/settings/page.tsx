"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ModelPicker } from "@/components/spaces/ModelPicker";
import { Section, SECTIONS, SettingsFields } from "@/components/spaces/SettingsFields";
import { Button, DeleteButton, Field, FormError, TextArea } from "@/components/ui";
import { patch, remove, type Connection, type Space } from "@/lib/api";
import { readSettings } from "@/lib/spaceForm";
import { useLoaded } from "@/lib/useLoaded";
import { useSubmit } from "@/lib/useSubmit";

export default function SpaceSettingsPage() {
  const { id } = useParams<{ id: string }>();
  const space = useLoaded<Space>(`/spaces/${id}`);
  const connections = useLoaded<Connection[]>("/connections");
  if (!space.data || !connections.data) return <FormError>{space.problem || connections.problem}</FormError>;
  return <SettingsForm space={space.data} connections={connections.data} />;
}

function SettingsForm({ space, connections }: { space: Space; connections: Connection[] }) {
  const router = useRouter();
  const [name, setName] = useState(space.name);
  const [models, setModels] = useState(space.models);
  const [state, setState] = useState<"same" | "changed" | "saved">("same");
  const { sending, failure, submit } = useSubmit({ name_taken: "name" });

  useEffect(() => {
    if (state !== "changed") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [state]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit(async () => {
      const saved = await patch<Space>(`/spaces/${space.id}`, {
        name: form.get("name"),
        description: form.get("description"),
        settings: readSettings(form),
        models,
      });
      setName(saved.name);
      setModels(saved.models);
      setState("saved");
    });
  }

  const errorFor = (field: string) => (failure?.field === field ? failure.message : undefined);
  return (
    <>
      <title>{`Settings for ${name} | Sourcebook`}</title>
      <Link href={`/spaces/${space.id}`} className="text-link inline-flex min-h-11 items-center break-words">
        Back to {name}
      </Link>
      <h1 className="mt-2 mb-4 text-4xl sm:text-5xl">Space settings</h1>
      <p className="mb-10 max-w-[60ch] text-lg text-soft">
        Search and answer settings count from your next question. After changing the embedding model or the
        document settings, prepare your documents again from the space’s page.
      </p>

      <div className="gap-10 lg:grid lg:grid-cols-[13rem_1fr]">
      <nav aria-label="Settings" className="sticky top-28 hidden self-start lg:block">
        <ul className="border-l border-line">
          {Object.entries(SECTIONS).map(([key, title]) => (
            <li key={key}>
              <a
                href={`#${key}`}
                className="-ml-px flex min-h-11 items-center border-l-2 border-transparent pl-5 text-muted transition hover:border-sage hover:text-ink"
              >
                {title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0">
      <form method="post" onSubmit={save} onChange={() => setState("changed")}>
        <Section id="about">
          <Field label="Name" name="name" maxLength={60} defaultValue={space.name} error={errorFor("name")} />
          <TextArea
            label="What it’s for (optional)"
            name="description"
            rows={3}
            maxLength={500}
            defaultValue={space.description}
            error={errorFor("description")}
          />
        </Section>
        <Section id="models">
          <ModelPicker connections={connections} models={models} onChange={setModels} />
        </Section>
        <SettingsFields settings={space.settings} errorFor={errorFor} />

        <div className="sticky bottom-4 z-20 rounded-2xl border border-edge/60 bg-field px-6 py-4 shadow-[0_-12px_40px_rgb(0_0_0/0.6)] sm:px-9">
          <FormError>{failure && `Not saved. ${failure.message}`}</FormError>
          <div className="flex items-center gap-4">
            <Button type="submit" disabled={sending}>
              {sending ? "Saving…" : "Save changes"}
            </Button>
            <p role="status" className="text-muted">
              {state === "saved" && "Saved."}
              {state === "changed" && "Not saved yet."}
            </p>
          </div>
        </div>
      </form>

      <section className="mt-14 px-6 sm:px-9">
        <h2 className="mb-2 text-2xl">Delete this space</h2>
        <p className="mb-5 text-muted">Everything in it goes too. Your AI providers stay.</p>
        <DeleteButton
          what={name}
          consequence="This can’t be undone."
          disabled={sending}
          onDelete={() =>
            submit(async () => {
              await remove(`/spaces/${space.id}`);
              router.push("/spaces");
            })
          }
        />
      </section>
      </div>
      </div>
    </>
  );
}
