"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AskBox } from "@/components/chat/AskBox";
import { Folder, hueOf } from "@/components/Folder";
import { Button } from "@/components/ui";
import { post, type ConversationWithMessages } from "@/lib/api";
import type { modelState } from "@/lib/route";
import { readiness, useWorkspace } from "@/lib/workspace";

/** The middle of a space before a conversation is open: the place to start one. */
export default function StartPage() {
  const workspace = useWorkspace();
  const { space, documents, setConversations, show } = workspace;
  const { chat, embedding, unfit, ready, preparing } = readiness(workspace);
  const router = useRouter();
  const canAsk = ready > 0 && chat !== "missing" && embedding !== "missing";

  async function ask(text: string) {
    const made = await post<ConversationWithMessages>(`/spaces/${space.id}/conversations`, { text });
    setConversations((all) => [made, ...all]);
    router.push(`/spaces/${space.id}/chat/${made.id}`);
  }

  return (
    <>
      <title>{`${space.name} | Sourcebook`}</title>
      <div className="workspace-scroll flex">
        <div className="m-auto w-full max-w-[680px] py-8 text-center">
          <div className="mb-7 flex justify-center">
            {/* A new key lets the papers drop in again when a document becomes ready. */}
            <Folder key={ready} hue={hueOf(space.id)} size="clamp(0.8rem, 3vw, 1.05rem)" open enter />
          </div>
          <h1 className="text-4xl break-words sm:text-5xl">{space.name}</h1>
          {space.description && (
            <p className="mx-auto mt-3 max-w-[52ch] text-lg whitespace-pre-line text-soft">{space.description}</p>
          )}
          {!canAsk && (
            <>
              <p className="mt-5 text-lg text-soft">
                {preparing
                  ? "Your documents are being prepared. You can ask as soon as one is ready."
                  : documents.length > 0
                    ? "None of your documents are ready yet."
                    : "Add a document, then ask about it here."}
              </p>
              <Button quiet onClick={() => show("documents")} className="workspace-narrow mt-5">
                {documents.length > 0 ? "See your documents" : "Add a document"}
              </Button>
            </>
          )}
          <ModelTrouble states={unfit ? [chat] : [chat, embedding]} />
        </div>
      </div>
      <div className="workspace-foot">
        <AskBox
          disabled={!canAsk}
          placeholder={
            !canAsk
              ? "Ask once a document is ready"
              : ready === 1
                ? "Ask about your document"
                : `Ask about your ${ready} documents`
          }
          onAsk={ask}
        />
      </div>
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
    <section className="panel mt-8 px-6 py-6 text-left">
      <h2 className="mb-1.5 text-xl">{messages[worst].title}</h2>
      <p className="max-w-[64ch] text-soft">{messages[worst].text}</p>
    </section>
  );
}
