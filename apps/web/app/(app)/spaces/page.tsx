"use client";

import Link from "next/link";
import { Folder, hueOf } from "@/components/Folder";
import { buttonLook, FormError } from "@/components/ui";
import type { Space } from "@/lib/api";
import { useLoaded } from "@/lib/useLoaded";

export default function SpacesPage() {
  const { data: spaces, problem } = useLoaded<Space[]>("/spaces");
  const create = (
    <Link href="/spaces/new" className={buttonLook()}>
      Create a space
    </Link>
  );
  return (
    <>
      <title>Spaces | Sourcebook</title>
      <FormError>{problem}</FormError>
      {spaces?.length === 0 && (
        <div className="flex flex-col items-center pt-10 text-center sm:pt-16">
          <Folder size="clamp(1.25rem, 5vw, 1.9rem)" open enter />
          <h1 className="mt-10 mb-4 text-4xl sm:text-5xl">No spaces yet</h1>
          <p className="mb-8 max-w-[44ch] text-lg text-soft">
            A space holds documents that belong together, such as a course or a client.
          </p>
          {create}
        </div>
      )}
      {spaces && spaces.length > 0 && (
        <>
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <h1 className="text-4xl sm:text-5xl">Spaces</h1>
            {create}
          </div>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {spaces.map((space) => (
              <li key={space.id}>
                <Link
                  href={`/spaces/${space.id}`}
                  className="panel group flex h-full overflow-hidden sm:flex-col transition duration-300 hover:-translate-y-1"
                >
                  <span
                    className="flex shrink-0 items-center justify-center px-5 pt-5 pb-4 text-[0.6rem] sm:pt-10 sm:pb-7 sm:text-[1.05rem]"
                    style={{
                      background: `radial-gradient(70% 90% at 50% 100%, color-mix(in oklab, ${hueOf(space.id)} 34%, transparent), transparent)`,
                    }}
                  >
                    <Folder hue={hueOf(space.id)} />
                  </span>
                  <span className="block min-w-0 grow self-stretch border-white/5 bg-black/25 p-5 max-sm:border-l sm:border-t">
                    <span className="block text-xl font-medium break-words">{space.name}</span>
                    {space.description && (
                      <span className="mt-1 line-clamp-2 block text-muted">{space.description}</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
