"use client";

import { useState, type FormEvent } from "react";
import { Button, FormError } from "@/components/ui";
import { useSubmit } from "@/lib/useSubmit";

/** Where a question is typed. While an answer is being written, its button stops it. */
export function AskBox({
  placeholder,
  disabled,
  onAsk,
  onStop,
}: {
  placeholder: string;
  disabled?: boolean;
  onAsk: (question: string) => Promise<void>;
  onStop?: () => void;
}) {
  const [text, setText] = useState("");
  const { sending, failure, submit } = useSubmit();

  function ask(event?: FormEvent) {
    event?.preventDefault();
    const question = text.trim();
    if (!question || sending || onStop) return;
    void submit(async () => {
      await onAsk(question);
      setText("");
    });
  }

  return (
    <form method="post" onSubmit={ask}>
      <FormError>{failure?.message}</FormError>
      <div className="flex items-end gap-3 rounded-2xl border border-edge bg-field p-2 pl-4 transition-colors focus-within:border-sage">
        <textarea
          aria-label="Your question"
          placeholder={placeholder}
          rows={1}
          maxLength={8000}
          disabled={disabled}
          value={text}
          onChange={({ target }) => setText(target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            ask();
          }}
          className="field-sizing-content max-h-60 min-h-11 min-w-0 grow resize-none bg-transparent py-2.5 outline-none placeholder:text-muted"
        />
        {onStop ? (
          <Button quiet onClick={onStop}>
            Stop
          </Button>
        ) : (
          <Button type="submit" disabled={disabled || sending || !text.trim()}>
            {sending ? "Asking…" : "Ask"}
          </Button>
        )}
      </div>
    </form>
  );
}
