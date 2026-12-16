"use client";

import { useState } from "react";
import { ApiError } from "./api";

type Failure = { field?: string; message: string };

/** Which form field an API error is about, so the message can sit beside it. */
function toFailure(error: unknown, fieldForCode: Record<string, string>): Failure {
  if (!(error instanceof ApiError)) return { message: "Something went wrong. Try again." };
  const invalid = error.code === "invalid_input" && error.message.match(/^(\w+): (.+)$/);
  if (invalid) return { field: invalid[1], message: invalid[2]! };
  return { field: fieldForCode[error.code], message: error.message };
}

export function useSubmit(fieldForCode: Record<string, string> = {}) {
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  async function submit(action: () => Promise<void>) {
    setSending(true);
    setFailure(null);
    try {
      await action();
    } catch (error) {
      setFailure(toFailure(error, fieldForCode));
    } finally {
      setSending(false);
    }
  }

  return { sending, failure, submit };
}
