"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Folder, hueOf } from "@/components/Folder";
import { Route } from "@/components/spaces/Route";
import { buttonLook, FormError } from "@/components/ui";
import type { Connection, Space } from "@/lib/api";
import { modelState } from "@/lib/route";
import { useLoaded } from "@/lib/useLoaded";

export default function SpacePage() {
  const { id } = useParams<{ id: string }>();
  const { data: space, problem } = useLoaded<Space>(`/spaces/${id}`);
  const connections = useLoaded<Connection[]>("/connections");
  if (!space || !connections.data) return <FormError>{problem || connections.problem}</FormError>;

  const chat = modelState(space, connections.data, "chat");
  const embedding = modelState(space, connections.data, "embedding");
  return (
    <>
      <title>{`${space.name} | Sourcebook`}</title>
      <section
        className="panel mb-6 flex flex-col items-center gap-x-14 gap-y-9 overflow-hidden px-6 py-12 sm:px-12 md:flex-row md:py-14"
        style={{
          backgroundImage: `radial-gradient(34rem 24rem at 12% 110%, color-mix(in oklab, ${hueOf(id)} 38%, transparent), transparent), linear-gradient(170deg, rgb(52 58 54 / 0.72), rgb(22 25 23 / 0.78))`,
        }}
      >
        <Folder hue={hueOf(id)} size="clamp(1.15rem, 4.5vw, 1.6rem)" open enter />
        <div className="min-w-0 text-center md:text-left">
          <h1 className="text-4xl break-words sm:text-5xl">{space.name}</h1>
          {space.description && (
            <p className="mt-3 max-w-[52ch] text-lg whitespace-pre-line text-soft">{space.description}</p>
          )}
          <Link href={`/spaces/${id}/settings`} className={`mt-7 ${buttonLook(true)}`}>
            Settings
          </Link>
        </div>
      </section>

      <section className="panel px-6 py-9 sm:px-12 sm:py-11">
        <Next chat={chat.state} embedding={embedding.state} />
        <div className="mt-10">
          <Route space={space} chat={chat} embedding={embedding} />
        </div>
      </section>
    </>
  );
}

type State = ReturnType<typeof modelState>["state"];

/** The one thing to do before this space can answer. */
function Next({ chat, embedding }: { chat: State; embedding: State }) {
  const states = [chat, embedding];
  const providers = (
    <Link href="/providers" className="text-link">
      AI provider
    </Link>
  );
  if (states.includes("missing")) {
    return (
      <>
        <h2 className="mb-2 text-2xl">This space needs a model</h2>
        <p className="max-w-[60ch] text-soft">
          Connect an {providers}, then choose its models in this space’s settings.
        </p>
      </>
    );
  }
  if (states.includes("failed")) {
    return (
      <>
        <h2 className="mb-2 text-2xl">A model needs changing</h2>
        <p className="max-w-[60ch] text-soft">
          One of these didn’t pass its check. See why under your {providers}, then choose another in settings.
        </p>
      </>
    );
  }
  if (states.includes("unchecked")) {
    return (
      <>
        <h2 className="mb-2 text-2xl">Check your models</h2>
        <p className="max-w-[60ch] text-soft">
          They’re chosen, but not proven yet. Open your {providers} and press Check models.
        </p>
      </>
    );
  }
  return (
    <>
      <h2 className="mb-2 text-2xl">Ready for documents</h2>
      <p className="max-w-[60ch] text-soft">
        Both models work. Adding documents and asking questions come in the next version.
      </p>
    </>
  );
}
