"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { ModelPicker } from "@/components/spaces/ModelPicker";
import { SettingsFields, TopicSection } from "@/components/spaces/SettingsFields";
import { TopicList } from "@/components/spaces/TopicList";
import { Button, DeleteButton, Field, FormError, TextArea } from "@/components/ui";
import { patch, remove, type Connection, type Space } from "@/lib/api";
import { isTopic, summaries, TOPICS, type Topic } from "@/lib/settingsTopics";
import { readSettings } from "@/lib/spaceForm";
import { useLoaded } from "@/lib/useLoaded";
import { useSubmit } from "@/lib/useSubmit";
import { useWarnOnLeave } from "@/lib/useWarnOnLeave";

export default function SpaceSettingsPage() {
  const { id } = useParams<{ id: string }>();
  const space = useLoaded<Space>(`/spaces/${id}`);
  const connections = useLoaded<Connection[]>("/connections");
  if (!space.data || !connections.data) return <FormError>{space.problem || connections.problem}</FormError>;
  return <SettingsForm space={space.data} connections={connections.data} />;
}

function SettingsForm({ space, connections }: { space: Space; connections: Connection[] }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const topic = useTopic();
  const [name, setName] = useState(space.name);
  const [settings, setSettings] = useState(space.settings); // as they are in the form now
  const [models, setModels] = useState(space.models);
  const [state, setState] = useState<"same" | "changed" | "saved">("same");
  const { sending, failure, submit } = useSubmit({ name_taken: "name" });
  useWarnOnLeave(state === "changed");

  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [topic]);

  // All topics stay in the form, so one that isn't open may hold the field that needs attention.
  useEffect(() => {
    const field = failure?.field;
    if (!field) return;
    const holder = form.current?.querySelector(`[name="${CSS.escape(field)}"]`);
    open(isTopic(field) ? field : topicOf(holder));
  }, [failure]);

  function changed() {
    setSettings(readSettings(new FormData(form.current!)));
    setState("changed");
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const wrong = event.currentTarget.querySelector<HTMLInputElement>(":is(input, textarea, select):invalid");
    if (wrong) {
      open(topicOf(wrong));
      // The browser can point at it only once its topic is showing.
      setTimeout(() => wrong.reportValidity(), 50);
      return;
    }
    const data = new FormData(event.currentTarget);
    void submit(async () => {
      const saved = await patch<Space>(`/spaces/${space.id}`, {
        name: data.get("name"),
        description: data.get("description"),
        settings: readSettings(data),
        models,
      });
      setName(saved.name);
      setModels(saved.models);
      setState("saved");
    });
  }

  const errorFor = (field: string) => (failure?.field === field ? failure.message : undefined);
  const { title, note } = TOPICS[topic];
  return (
    <div className="workspace settings">
      <title>{`Settings for ${name} | Sourcebook`}</title>
      <nav aria-label="Settings" className="settings-side">
        <Link href={`/spaces/${space.id}`} className="text-link inline-flex min-h-11 items-center break-words">
          Back to {name}
        </Link>
        <h1 className="mt-1 mb-4 text-2xl">Space settings</h1>
        <TopicList current={topic} now={summaries(name, models, settings)} />
      </nav>

      {/* noValidate, because the browser can't point at a field in a topic that isn't open. */}
      <form ref={form} method="post" noValidate onSubmit={save} onChange={changed} className="settings-form">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line px-5 py-4 sm:px-8">
          <div className="min-w-0 grow basis-28">
            <h2 className="text-xl sm:text-2xl">{title}</h2>
          </div>
          <p role="status" className="text-sm text-muted">
            {state === "saved" && "Saved."}
            {state === "changed" && "Not saved yet"}
          </p>
          <Button type="submit" disabled={sending || state !== "changed"}>
            {sending ? "Saving…" : "Save changes"}
          </Button>
        </div>

        <div ref={scroller} className="settings-scroll">
          <div className="max-w-[900px]">
            <FormError>{failure && `Not saved. ${failure.message}`}</FormError>
            {note && <p className="mb-7 max-w-[64ch] text-muted">{note}</p>}
            <TopicSection id="about" open={topic}>
              <Field label="Name" name="name" maxLength={60} defaultValue={space.name} error={errorFor("name")} />
              <TextArea
                label="What it’s for (optional)"
                name="description"
                rows={3}
                maxLength={500}
                defaultValue={space.description}
                error={errorFor("description")}
              />
              <div className="mt-10 border-t border-line pt-7">
                <h3 className="mb-1.5 text-lg font-medium">Delete this space</h3>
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
              </div>
            </TopicSection>
            <TopicSection id="models" open={topic}>
              <ModelPicker connections={connections} models={models} onChange={setModels} />
            </TopicSection>
            <SettingsFields settings={space.settings} open={topic} errorFor={errorFor} />
          </div>
        </div>
      </form>
    </div>
  );
}

/** The open topic is part of the address, so it can be linked to and the back button works. */
function useTopic(): Topic {
  const hash = useSyncExternalStore(
    (listener) => {
      addEventListener("hashchange", listener);
      return () => removeEventListener("hashchange", listener);
    },
    () => location.hash.slice(1),
    () => "",
  );
  return isTopic(hash) ? hash : "about";
}

const open = (topic: string | undefined) => {
  if (topic) location.hash = topic;
};

const topicOf = (field: Element | null | undefined) => field?.closest<HTMLElement>("[data-topic]")?.dataset.topic;
