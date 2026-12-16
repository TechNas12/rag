"use client";

import Link from "next/link";
import { DeleteButton } from "@/components/ui";
import { remove, type Conversation } from "@/lib/api";
import { useSubmit } from "@/lib/useSubmit";

type Props = { conversations: Conversation[]; current?: string; onDeleted: (id: string) => void };

export function ConversationList({ conversations, current, onDeleted }: Props) {
  return (
    <ul className="-mx-3">
      {conversations.map((one) => (
        <Row key={one.id} one={one} isCurrent={one.id === current} onDeleted={() => onDeleted(one.id)} />
      ))}
    </ul>
  );
}

type RowProps = { one: Conversation; isCurrent: boolean; onDeleted: () => void };

function Row({ one, isCurrent, onDeleted }: RowProps) {
  const { sending, failure, submit } = useSubmit();
  return (
    <li className="flex flex-wrap items-center gap-x-1 gap-y-2">
      <Link
        aria-current={isCurrent ? "page" : undefined}
        title={one.title}
        href={`/spaces/${one.space_id}/chat/${one.id}`}
        className="min-w-0 grow basis-0 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/5 aria-[current=page]:bg-sage/20"
      >
        <span className="block truncate">{one.title}</span>
        <span className="block text-sm text-muted">
          {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(one.created_at))}
        </span>
      </Link>
      <DeleteButton
        icon
        what={`“${one.title}”`}
        consequence="It disappears from the app, but its contents stay in the database."
        confirm="Delete"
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
