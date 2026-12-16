"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { buttonLook, FormError } from "@/components/ui";
import type { Space } from "@/lib/api";
import { useLoaded } from "@/lib/useLoaded";

const NEEDED = { chat: "answering", embedding: "finding passages" } as const;

export default function SpacePage() {
  const { id } = useParams<{ id: string }>();
  const { data: space, problem } = useLoaded<Space>(`/spaces/${id}`);
  if (!space) return <FormError>{problem}</FormError>;

  const missing = (["chat", "embedding"] as const).filter((role) => !space.models[role]);
  return (
    <>
      <title>{`${space.name} | Sourcebook`}</title>
      <div className="mb-3 flex items-start justify-between gap-4">
        <h1 className="min-w-0 text-3xl break-words">{space.name}</h1>
        <Link href={`/spaces/${id}/settings`} className={buttonLook(true)}>
          Settings
        </Link>
      </div>
      {space.description && <p className="max-w-[60ch] text-lg whitespace-pre-line text-muted">{space.description}</p>}

      <div className="mt-10 border-t border-line pt-8">
        {missing.length > 0 ? (
          <>
            <h2 className="mb-2 text-xl">This space needs a model</h2>
            <p className="max-w-[60ch]">
              Nothing is chosen yet for {missing.map((role) => NEEDED[role]).join(" or ")}. Connect an{" "}
              <Link href="/providers" className="text-link">
                AI provider
              </Link>
              , then choose its models in this space’s settings.
            </p>
          </>
        ) : (
          <>
            <h2 className="mb-2 text-xl">Ready for documents</h2>
            <p className="max-w-[60ch]">
              The models are chosen. Adding documents and asking questions come in the next version.
            </p>
          </>
        )}
      </div>
    </>
  );
}
