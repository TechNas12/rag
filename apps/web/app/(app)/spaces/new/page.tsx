"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { Button, Field, FormError, TextArea } from "@/components/ui";
import { post, type Space } from "@/lib/api";
import { useSubmit } from "@/lib/useSubmit";

export default function NewSpacePage() {
  const router = useRouter();
  const { sending, failure, submit } = useSubmit({ name_taken: "name" });

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    void submit(async () => router.push(`/spaces/${(await post<Space>("/spaces", form)).id}`));
  }

  const errorFor = (field: string) => (failure?.field === field ? failure.message : undefined);
  return (
    <>
      <title>New space | Sourcebook</title>
      <h1 className="mb-8 text-3xl">New space</h1>
      <form method="post" onSubmit={create} className="max-w-[480px]">
        <FormError>{!failure?.field && failure?.message}</FormError>
        <Field label="Name" name="name" maxLength={60} autoComplete="off" autoFocus error={errorFor("name")} />
        <TextArea
          label="What it’s for (optional)"
          name="description"
          maxLength={500}
          rows={3}
          error={errorFor("description")}
        />
        <Button type="submit" disabled={sending}>
          {sending ? "Creating space…" : "Create space"}
        </Button>
      </form>
    </>
  );
}
