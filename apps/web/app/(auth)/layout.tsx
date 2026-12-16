import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[408px] flex-col justify-center px-6 py-12">
      <Link
        href="/"
        className="mb-12 inline-flex min-h-11 items-center self-start text-lg font-medium tracking-tight"
      >
        Sourcebook
      </Link>
      {children}
    </main>
  );
}
