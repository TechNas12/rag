"use client";

import Link from "next/link";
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
        <>
          <h1 className="mb-4 text-3xl">No spaces yet</h1>
          <p className="mb-8 max-w-[60ch] text-lg">
            A space holds documents that belong together, such as a course or a client.
          </p>
          {create}
        </>
      )}
      {spaces && spaces.length > 0 && (
        <>
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-3xl">Spaces</h1>
            {create}
          </div>
          <ul className="border-t border-line">
            {spaces.map((space) => (
              <li key={space.id} className="border-b border-line">
                <Link href={`/spaces/${space.id}`} className="group block py-5">
                  <span className="text-lg font-medium break-words group-hover:underline">{space.name}</span>
                  {space.description && (
                    <span className="mt-1 line-clamp-2 block text-muted">{space.description}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
