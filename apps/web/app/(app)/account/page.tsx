"use client";

import { useState, type FormEvent } from "react";
import { Button, Field, FormError, NewPasswordField } from "@/components/ui";
import { post } from "@/lib/api";
import { useUser } from "@/lib/session";
import { useSubmit } from "@/lib/useSubmit";

export default function AccountPage() {
  const user = useUser();
  const [changed, setChanged] = useState(false);
  const password = useSubmit({ wrong_password: "current_password" });
  const signOut = useSubmit();

  function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setChanged(false);
    void password.submit(async () => {
      await post("/auth/password", {
        current_password: form.get("current_password"),
        new_password: form.get("new_password"),
      });
      element.reset();
      setChanged(true);
    });
  }

  const { failure, sending } = password;
  const errorFor = (field: string) => (failure?.field === field ? failure.message : undefined);
  return (
    <div className="panel mx-auto max-w-[728px] p-6 sm:p-10">
      <title>Account | Sourcebook</title>
      <h1 className="mb-2 text-3xl">{user.username}</h1>
      <p className="mb-12 break-words text-muted">{user.email}</p>

      <h2 className="mb-2 text-xl">Change password</h2>
      <p className="mb-6 text-muted">This signs you out on your other devices.</p>
      <form method="post" onSubmit={changePassword} className="max-w-[360px]">
        <FormError>{!failure?.field && failure?.message}</FormError>
        <input type="hidden" autoComplete="username" value={user.username} readOnly />
        <Field
          label="Current password"
          name="current_password"
          type="password"
          autoComplete="current-password"
          error={errorFor("current_password")}
        />
        <NewPasswordField label="New password" name="new_password" error={errorFor("new_password")} />
        <Button type="submit" disabled={sending}>
          {sending ? "Changing password…" : "Change password"}
        </Button>
        <p role="status" className="mt-4">
          {changed && "Password changed."}
        </p>
      </form>

      <div className="mt-12 border-t border-line pt-8">
        <FormError>{signOut.failure?.message}</FormError>
        <Button
          quiet
          disabled={signOut.sending}
          onClick={() =>
            signOut.submit(async () => {
              await post("/auth/logout");
              location.assign("/login");
            })
          }
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}
