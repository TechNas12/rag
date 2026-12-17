"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ConversationList } from "@/components/chat/ConversationList";
import { Folder, hueOf } from "@/components/Folder";
import { buttonLook } from "@/components/ui";
import { useWorkspace } from "@/lib/workspace";

export function ConversationsPanel() {
  const { space, conversations, setConversations } = useWorkspace();
  const { conversation: current } = useParams<{ conversation?: string }>();
  const router = useRouter();
  const home = `/spaces/${space.id}`;
  return (
    <div className="flex min-h-full flex-col">
      <Link href={home} className="mb-5 flex items-center gap-4 rounded-lg">
        <Folder hue={hueOf(space.id)} size="0.28rem" />
        <span className="min-w-0 text-lg font-medium break-words">{space.name}</span>
      </Link>
      <Link href={home} className={`${buttonLook()} mb-6 w-full`}>
        New conversation
      </Link>
      <h2 className="mb-2 text-sm text-muted">Conversations</h2>
      {conversations.length === 0 && <p className="text-muted">None yet</p>}
      <ConversationList
        conversations={conversations}
        current={current}
        onDeleted={(gone) => {
          setConversations((all) => all.filter(({ id }) => id !== gone));
          if (gone === current) router.push(home);
        }}
      />
      <Link
        href={`${home}/settings`}
        className="mt-auto inline-flex min-h-11 items-center pt-6 text-muted transition-colors hover:text-ink"
      >
        Space settings
      </Link>
    </div>
  );
}
