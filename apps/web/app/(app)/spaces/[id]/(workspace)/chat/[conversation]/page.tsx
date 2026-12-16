"use client";

import { useParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { Answer } from "@/components/chat/Answer";
import { AskBox } from "@/components/chat/AskBox";
import { PassagePanel, type Shown } from "@/components/chat/PassagePanel";
import { FormError } from "@/components/ui";
import {
  api,
  post,
  type ConversationWithMessages,
  type Message,
  type Passage,
} from "@/lib/api";
import { useLoaded } from "@/lib/useLoaded";
import { useStayAtTheEnd } from "@/lib/useStayAtTheEnd";
import { useSubmit } from "@/lib/useSubmit";

export default function ChatPage() {
  const { conversation } = useParams<{ conversation: string }>();
  // The key makes each conversation start afresh, instead of showing the last one while it loads.
  return <Chat key={conversation} conversationId={conversation} />;
}

function Chat({ conversationId }: { conversationId: string }) {
  const path = `/conversations/${conversationId}`;
  const { data: conversation, setData, problem } = useLoaded<ConversationWithMessages>(path);
  const [shown, setShown] = useState<Shown | null>(null);
  const { failure, submit } = useSubmit();
  const scroller = useRef<HTMLDivElement>(null);
  const messages = conversation?.messages ?? [];
  const last = messages.at(-1);
  const writing = last?.status === "writing";
  useStayAtTheEnd(scroller, writing, messages.length);

  const close = useCallback(() => setShown(null), []);
  const reload = () => submit(async () => setData(await api<ConversationWithMessages>(path)));
  const openPassage = (passageId: string) =>
    submit(async () => setShown(await api<Passage>(`/passages/${passageId}`)));

  function openCitation(message: Message, number: number) {
    const found = message.citations.find((one) => one.number === number);
    if (found) setShown({ ...found, text: found.quote });
  }

  if (!conversation) {
    return (
      <div className="workspace-scroll">
        <FormError>{problem}</FormError>
      </div>
    );
  }
  return (
    <>
      <title>{`${conversation.title} | Sourcebook`}</title>
      <div ref={scroller} className="workspace-scroll">
        <div className="mx-auto max-w-[760px] py-6">
          <h1 className="sr-only">{conversation.title}</h1>

          <ol className="space-y-9">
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
        </div>
      </div>
      <div className="mx-auto w-full max-w-[760px] px-4 pt-2 pb-4">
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
    </>
  );
}
