"use client";

import Link from "next/link";
import { DeleteButton } from "@/components/ui";
import { remove, type Conversation } from "@/lib/api";
import { useSubmit } from "@/lib/useSubmit";

type Props = { conversations: Conversation[]; onDeleted: (id: string) => void };

export function ConversationList({ conversations, onDeleted }: Props) {
  return (
    <ul className="-mx-3">
      {conversations.map((one) => (
        <Row key={one.id} one={one} onDeleted={() => onDeleted(one.id)} />
      ))}
    </ul>
  );
}

function Row({ one, onDeleted }: { one: Conversation; onDeleted: () => void }) {
  const { sending, failure, submit } = useSubmit();
  return (
    <li className="flex flex-wrap items-center gap-x-1 gap-y-2">
      <Link
        href={`/spaces/${one.space_id}/chat/${one.id}`}
        className="min-w-0 grow basis-0 rounded-xl px-3 py-3 transition-colors hover:bg-white/5"
      >
        <span className="block break-words">{one.title}</span>
        <span className="block text-sm text-muted">
          {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(one.created_at))}
        </span>
      </Link>
      <DeleteConversation
        icon
        title={one.title}
        disabled={sending}
        onDelete={() =>
          submit(async () => {
            await remove(`/conversations/${one.id}`);
            onDeleted();
          })
        }
      />
      {failure && (
        <p role="alert" className="w-full px-3 text-sm text-alert">
          {failure.message}
        </p>
      )}
    </li>
  );
}

type DeleteProps = { title: string; icon?: boolean; disabled: boolean; onDelete: () => void };

export function DeleteConversation({ title, ...props }: DeleteProps) {
  return (
    <DeleteButton
      what={`“${title}”`}
      consequence="It disappears from the app, but its contents stay in the database."
      confirm="Delete"
      {...props}
    />
  );
}
