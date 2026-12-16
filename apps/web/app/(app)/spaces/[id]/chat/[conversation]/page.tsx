"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { Answer } from "@/components/chat/Answer";
import { AskBox } from "@/components/chat/AskBox";
import { DeleteConversation } from "@/components/chat/ConversationList";
import { PassagePanel, type Shown } from "@/components/chat/PassagePanel";
import { FormError } from "@/components/ui";
import {
  api,
  post,
  remove,
  type ConversationWithMessages,
  type Message,
  type Passage,
  type Space,
} from "@/lib/api";
import { useLoaded } from "@/lib/useLoaded";
import { useStayAtTheEnd } from "@/lib/useStayAtTheEnd";
import { useSubmit } from "@/lib/useSubmit";

export default function ChatPage() {
  const { id, conversation: conversationId } = useParams<{ id: string; conversation: string }>();
  const path = `/conversations/${conversationId}`;
  const router = useRouter();
  const space = useLoaded<Space>(`/spaces/${id}`);
  const { data: conversation, setData, problem } = useLoaded<ConversationWithMessages>(path);
  const [shown, setShown] = useState<Shown | null>(null);
  const { sending, failure, submit } = useSubmit();
  const end = useRef<HTMLDivElement>(null);
  const messages = conversation?.messages ?? [];
  const last = messages.at(-1);
  const writing = last?.status === "writing";
  useStayAtTheEnd(end, writing, messages.length);

  const close = useCallback(() => setShown(null), []);
  const reload = () => submit(async () => setData(await api<ConversationWithMessages>(path)));
  const openPassage = (passageId: string) =>
    submit(async () => setShown(await api<Passage>(`/passages/${passageId}`)));

  function openCitation(message: Message, number: number) {
    const found = message.citations.find((one) => one.number === number);
    if (found) setShown({ ...found, text: found.quote });
  }

  if (!conversation) return <FormError>{problem}</FormError>;
  return (
    <div className={shown ? "lg:pr-[26rem]" : "mx-auto max-w-[780px]"}>
      <title>{`${conversation.title} | Sourcebook`}</title>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={`/spaces/${id}`} className="text-link inline-flex min-h-11 items-center break-words">
          Back to {space.data?.name ?? "the space"}
        </Link>
        <DeleteConversation
          title={conversation.title}
          disabled={sending}
          onDelete={() =>
            submit(async () => {
              await remove(path);
              router.push(`/spaces/${id}`);
            })
          }
        />
      </div>
      <h1 className="sr-only">{conversation.title}</h1>

      <ol className="mt-8 space-y-9">
        {messages.map((message) =>
          message.role === "user" ? (
            <li
              key={message.id}
              className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-sage/20 px-5 py-3 break-words whitespace-pre-line"
            >
              {message.text}
            </li>
          ) : (
            <li key={message.id}>
              <Answer
                message={message}
                onEnd={reload}
                onCite={(number) => openCitation(message, number)}
                onOpen={openPassage}
              />
            </li>
          ),
        )}
      </ol>
      <div className="mt-6">
        <FormError>{failure?.message}</FormError>
      </div>
      <div ref={end} className="scroll-mb-32" />

      <div className="sticky bottom-0 z-20 -mx-2 bg-linear-to-t from-black via-black/90 to-transparent px-2 pt-8 pb-5">
        <AskBox
          placeholder="Ask a follow-up"
          onAsk={async (text) => {
            setShown(null);
            setData(await post<ConversationWithMessages>(`${path}/messages`, { text }));
          }}
          onStop={writing ? () => submit(() => post(`/messages/${last.id}/stop`)) : undefined}
        />
      </div>
      {shown && <PassagePanel shown={shown} onClose={close} />}
    </div>
  );
}
