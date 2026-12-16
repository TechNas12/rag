"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Field, FormError, NewPasswordField } from "@/components/ui";
import { api, post, type SignupStatus } from "@/lib/api";
import { HOME } from "@/lib/returnTo";
import { useSubmit } from "@/lib/useSubmit";

type Mode = "loading" | "first" | "invited" | "closed" | "failed";

export default function SignupPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("loading");
  const { sending, failure, submit } = useSubmit({
    username_taken: "username",
    email_taken: "email",
  });

  useEffect(() => {
    function chooseMode() {
      api<SignupStatus>("/auth/signup-status")
        .then((status) => {
          const invited = new URLSearchParams(location.hash.slice(1)).has("invite");
          setMode(status.open ? "first" : invited ? "invited" : "closed");
        })
        .catch(() => setMode("failed"));
    }
    chooseMode();
    // Opening an invite link in a tab that is already here doesn't reload the page.
    window.addEventListener("hashchange", chooseMode);
    return () => window.removeEventListener("hashchange", chooseMode);
  }, []);

  function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit(async () => {
      await post("/auth/signup", {
        username: form.get("username"),
        email: form.get("email"),
        password: form.get("password"),
        invite_token: new URLSearchParams(location.hash.slice(1)).get("invite"),
      });
      router.replace(HOME);
    });
  }

  const title = <title>Create account | Sourcebook</title>;
  if (mode === "loading") return title;
  if (mode === "failed") {
    return (
      <>
        {title}
        <p role="alert">Can’t reach the server. Check your connection and reload the page.</p>
      </>
    );
  }
  if (mode === "closed") {
    return (
      <>
        {title}
        <h1 className="mb-4 text-4xl">You need an invite</h1>
        <p className="mb-6">Ask your admin for an invite link, then open it here to create your account.</p>
        <Link href="/login" className="text-link inline-flex min-h-11 items-center font-medium">
          Sign in instead
        </Link>
      </>
    );
  }

  const errorFor = (field: string) => (failure?.field === field ? failure.message : undefined);
  const shown = ["username", "email", "password"].includes(failure?.field ?? "");
  return (
    <form method="post" onSubmit={signUp}>
      {title}
      <h1 className="mb-4 text-4xl">Create your account</h1>
      <p className="mb-7 text-muted">
        {mode === "first"
          ? "This is the first account, so it will be the admin. Everyone after you needs an invite."
          : "Your documents and questions are private to your account."}
      </p>
      <FormError>{!shown && failure?.message}</FormError>
      <Field
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        error={errorFor("username")}
      />
      <Field label="Email" name="email" type="email" autoComplete="email" error={errorFor("email")} />
      <NewPasswordField label="Password" name="password" error={errorFor("password")} />
      <Button type="submit" disabled={sending} className="w-full">
        {sending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
