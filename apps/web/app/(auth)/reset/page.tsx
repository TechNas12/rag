"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, FormError, NewPasswordField } from "@/components/ui";
import { post } from "@/lib/api";
import { useSubmit } from "@/lib/useSubmit";

export default function ResetPage() {
  const [done, setDone] = useState(false);
  const { sending, failure, submit } = useSubmit();

  function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit(async () => {
      await post("/auth/reset", {
        token: new URLSearchParams(location.hash.slice(1)).get("token") ?? "",
        password: form.get("password"),
      });
      setDone(true);
    });
  }

  const title = <title>Choose a new password | Sourcebook</title>;
  if (done) {
    return (
      <div role="status">
        {title}
        <h1 className="mb-4 text-4xl">Password changed</h1>
        <p className="mb-6">You’ve been signed out everywhere. Sign in with your new password.</p>
        <Link href="/login" className="text-link inline-flex min-h-11 items-center font-medium">
          Sign in
        </Link>
      </div>
    );
  }
  const fieldError = failure?.field === "password" ? failure.message : undefined;
  return (
    <form method="post" onSubmit={reset}>
      {title}
      <h1 className="mb-7 text-4xl">Choose a new password</h1>
      <FormError>{!fieldError && failure?.message}</FormError>
      <NewPasswordField label="New password" name="password" error={fieldError} />
      <Button type="submit" disabled={sending} className="w-full">
        {sending ? "Changing password…" : "Change password"}
      </Button>
    </form>
  );
}
