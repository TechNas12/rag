"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { api, ApiError, type User } from "@/lib/api";
import { SessionContext } from "@/lib/session";

export default function AppLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    api<User>("/auth/me")
      .then(setUser)
      // When the session has ended, api() is already on its way to the sign-in page.
      .catch((error) => {
        if (!(error instanceof ApiError && error.status === 401)) setProblem(error.message);
      });
  }, []);

  if (problem) {
    return (
      <main className="mx-auto max-w-[728px] px-6 py-24">
        <p role="alert" className="mb-6">
          {problem}
        </p>
        <Button onClick={() => location.reload()}>Try again</Button>
      </main>
    );
  }
  if (!user) return null;

  const tab = (href: string, label: string) => (
    <Link
      href={href}
      aria-current={pathname.startsWith(href) ? "page" : undefined}
      className="inline-flex min-h-11 items-center truncate text-muted hover:text-ink aria-[current=page]:text-ink"
    >
      {label}
    </Link>
  );
  return (
    <SessionContext value={user}>
      <div aria-hidden className="night night-quiet fixed inset-0 -z-10" />
      <header className="sticky top-0 z-30 border-b border-white/5 bg-black/55 backdrop-blur-lg">
        <div className="mx-auto flex min-h-16 max-w-[1120px] items-center justify-between gap-4 px-6">
        <Link href="/spaces" className="inline-flex min-h-11 items-center text-lg font-medium tracking-tight">
          Sourcebook
        </Link>
        <nav aria-label="Main" className="flex min-w-0 gap-4 sm:gap-6">
          {tab("/providers", "AI providers")}
          {user.is_admin && tab("/admin", "People")}
          {tab("/account", user.username)}
        </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[1120px] px-6 pt-10 pb-24 sm:pt-14">{children}</main>
    </SessionContext>
  );
}
