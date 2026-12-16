"use client";

import { useRouter } from "next/navigation";
import { useEffect, type FormEvent } from "react";
import { Button, Field, FormError } from "@/components/ui";
import { api, post, type SignupStatus } from "@/lib/api";
import { safeReturnTo } from "@/lib/returnTo";
import { useSubmit } from "@/lib/useSubmit";

export default function LoginPage() {
  const router = useRouter();
  const { sending, failure, submit } = useSubmit();

  // On a new server there is nobody to sign in as yet.
  useEffect(() => {
    api<SignupStatus>("/auth/signup-status")
      .then((status) => status.open && router.replace("/signup"))
      .catch(() => {});
  }, [router]);

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit(async () => {
      await post("/auth/login", {
        identifier: form.get("identifier"),
        password: form.get("password"),
      });
      router.replace(safeReturnTo(new URLSearchParams(location.search).get("next")));
    });
  }

  return (
    <form method="post" onSubmit={signIn}>
      <title>Sign in | Sourcebook</title>
      <h1 className="mb-7 text-4xl">Sign in</h1>
      <FormError>{failure?.message}</FormError>
      <Field
        label="Username or email"
        name="identifier"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
      />
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
      <Button type="submit" disabled={sending} className="w-full">
        {sending ? "Signing in…" : "Sign in"}
      </Button>
      <p className="mt-5 text-sm text-muted">Forgot your password? Ask your admin for a reset link.</p>
    </form>
  );
}
