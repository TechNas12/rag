import Link from "next/link";
import type { ReactNode } from "react";
import { Folder } from "@/components/Folder";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[1000px] items-center justify-center gap-20 px-6 py-12 lg:justify-between">
      <div aria-hidden className="night night-quiet fixed inset-0 -z-10" />
      <div className="hidden lg:block">
        <Folder size="2.5rem" open enter />
      </div>
      <div className="flex w-full max-w-[420px] flex-col">
      <Link
        href="/"
        className="mb-6 inline-flex min-h-11 items-center self-start text-lg font-medium tracking-tight"
      >
        Sourcebook
      </Link>
      <div className="panel p-6 sm:p-9">{children}</div>
      </div>
    </main>
  );
}
