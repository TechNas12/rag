"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AskBox } from "@/components/chat/AskBox";
import { DocumentList } from "@/components/documents/DocumentList";
import { EmbeddingFix } from "@/components/documents/EmbeddingFix";
import { Uploader } from "@/components/documents/Uploader";
import { Folder, hueOf } from "@/components/Folder";
import { Route } from "@/components/spaces/Route";
import { Button, buttonLook, FormError } from "@/components/ui";
import {
  post,
  type Connection,
  type Conversation,
  type ConversationWithMessages,
  type Space,
} from "@/lib/api";
import { modelState } from "@/lib/route";
import { useDocuments } from "@/lib/useDocuments";
import { useLoaded } from "@/lib/useLoaded";
import { useSubmit } from "@/lib/useSubmit";

export default function SpacePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: space, setData: setSpace, problem } = useLoaded<Space>(`/spaces/${id}`);
  const connections = useLoaded<Connection[]>("/connections");
  const conversations = useLoaded<Conversation[]>(`/spaces/${id}/conversations`);
  const { documents, refresh, problem: listProblem } = useDocuments(id);
  if (!space || !connections.data || !documents) {
    return <FormError>{problem || connections.problem || listProblem}</FormError>;
  }

  const chat = modelState(space, connections.data, "chat");
  const embedding = modelState(space, connections.data, "embedding");
  const states = [chat.state, embedding.state];
  const unfit =
    embedding.state === "failed" ||
    (embedding.state === "unchecked" && documents.some(({ status }) => status === "failed"));
  const ready = documents.filter(({ searchable }) => searchable).length;
  const outdated = documents.filter((one) => one.outdated && one.status === "ready").length;
  return (
    <>
      <title>{`${space.name} | Sourcebook`}</title>
      <section
        className="panel mb-6 overflow-hidden px-6 py-8 sm:px-10"
        style={{
          backgroundImage: `radial-gradient(34rem 20rem at 8% 110%, color-mix(in oklab, ${hueOf(id)} 34%, transparent), transparent), linear-gradient(170deg, rgb(52 58 54 / 0.72), rgb(22 25 23 / 0.78))`,
        }}
      >
        <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
          {/* A new key lets the papers drop in again when a document becomes ready. */}
          <Folder key={ready} hue={hueOf(id)} size="clamp(0.8rem, 3vw, 1.1rem)" open enter />
          <div className="min-w-0 grow basis-60">
            <h1 className="text-4xl break-words sm:text-5xl">{space.name}</h1>
            {space.description && (
              <p className="mt-2 max-w-[60ch] text-lg whitespace-pre-line text-soft">{space.description}</p>
            )}
          </div>
          <Link href={`/spaces/${id}/settings`} className={buttonLook(true)}>
            Settings
          </Link>
        </div>
        {ready > 0 && !states.includes("missing") && (
          <div className="mt-8">
            <AskBox
              placeholder={ready === 1 ? "Ask about your document" : `Ask about your ${ready} documents`}
              onAsk={async (text) => {
                const made = await post<ConversationWithMessages>(`/spaces/${id}/conversations`, { text });
                router.push(`/spaces/${id}/chat/${made.id}`);
              }}
            />
          </div>
        )}
      </section>

      <ModelTrouble states={unfit ? [chat.state] : states} />

      <div className="mb-6 grid items-start gap-6 lg:grid-cols-[1.15fr_1fr]">
        <section className="panel min-w-0 p-6 sm:p-9">
          <h2 className="mb-5 text-2xl">Documents</h2>
          <FormError>{listProblem}</FormError>
          {outdated > 0 && <Rebuild spaceId={id} count={outdated} onStarted={refresh} />}
          {embedding.state === "missing" ? (
            <p className="text-muted">Choose an embedding model first. It’s what makes documents searchable.</p>
          ) : unfit ? (
            <EmbeddingFix
              space={space}
              connections={connections.data}
              documents={documents}
              onFixed={(changed, checked) => {
                setSpace(changed);
                connections.setData(checked);
                void refresh();
              }}
            />
          ) : (
            <Uploader spaceId={id} onAdded={refresh} />
          )}
          {documents.length > 0 && (
            <div className="mt-5">
              <DocumentList spaceId={id} documents={documents} onChange={refresh} />
            </div>
          )}
        </section>

        <section className="panel min-w-0 p-6 sm:p-9">
          <h2 className="mb-5 text-2xl">Conversations</h2>
          <FormError>{conversations.problem}</FormError>
          {conversations.data?.length === 0 && (
            <p className="text-muted">
              {ready > 0 ? "None yet. Ask your first question above." : "Add a document, then ask about it."}
            </p>
          )}
          <ul className="-mx-3">
            {conversations.data?.map((one) => (
              <li key={one.id}>
                <Link
                  href={`/spaces/${id}/chat/${one.id}`}
                  className="block rounded-xl px-3 py-3 transition-colors hover:bg-white/5"
                >
                  <span className="block break-words">{one.title}</span>
                  <span className="block text-sm text-muted">
                    {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(one.created_at))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="panel px-6 py-9 sm:px-10">
        <h2 className="mb-8 text-2xl">The way a question goes</h2>
        <Route space={space} chat={chat} embedding={embedding} ready={ready} />
      </section>
    </>
  );
}

type State = ReturnType<typeof modelState>["state"];

/** Says what to do about the models, when there is something to do. */
function ModelTrouble({ states }: { states: State[] }) {
  const providers = (
    <Link href="/providers" className="text-link">
      AI provider
    </Link>
  );
  const messages = {
    missing: {
      title: "This space needs a model",
      text: <>Connect an {providers}, then choose its models in this space’s settings.</>,
    },
    failed: {
      title: "A model needs changing",
      text: <>One of them didn’t pass its check. See why under your {providers}, then choose another in settings.</>,
    },
    unchecked: {
      title: "Check your models",
      text: <>They’re chosen, but not proven yet. Open your {providers} and press Check models.</>,
    },
  };
  const worst = (["missing", "failed", "unchecked"] as const).find((state) => states.includes(state));
  if (!worst) return null;
  return (
    <section className="panel mb-6 px-6 py-7 sm:px-10">
      <h2 className="mb-1.5 text-2xl">{messages[worst].title}</h2>
      <p className="max-w-[64ch] text-soft">{messages[worst].text}</p>
    </section>
  );
}

function Rebuild({ spaceId, count, onStarted }: { spaceId: string; count: number; onStarted: () => void }) {
  const { sending, failure, submit } = useSubmit();
  return (
    <div className="mb-5 rounded-2xl border border-sage/50 bg-sage/10 p-5">
      <p className="mb-4">
        The settings changed since {count === 1 ? "a document was" : `${count} documents were`} prepared.
        Preparing {count === 1 ? "it" : "them"} again sends the text to your embedding provider once more.
      </p>
      <FormError>{failure?.message}</FormError>
      <Button
        disabled={sending}
        onClick={() =>
          submit(async () => {
            await post(`/spaces/${spaceId}/rebuild`);
            onStarted();
          })
        }
      >
        Prepare again
      </Button>
    </div>
  );
}
