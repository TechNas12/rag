"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Message, Step } from "@/lib/api";
import { linkCitations } from "@/lib/citations";
import { HowFound } from "./HowFound";

type Props = {
  message: Message;
  onEnd: () => void;
  onCite: (number: number) => void;
  onOpen: (passageId: string) => void;
};

export function Answer({ message, onEnd, onCite, onOpen }: Props) {
  if (message.status === "writing") return <LiveAnswer id={message.id} onEnd={onEnd} onOpen={onOpen} />;
  return (
    <>
      <Words text={message.text} onCite={onCite} />
      {message.status === "stopped" && <p className="mt-3 text-sm text-muted">You stopped this answer.</p>}
      {message.problem && (
        <p role="alert" className="mt-3 text-alert">
          {message.problem}
        </p>
      )}
      <HowFound steps={message.steps} live={false} onOpen={onOpen} />
    </>
  );
}

/** Follows an answer while it is written. The browser reconnects by itself and misses nothing. */
function LiveAnswer({ id, onEnd, onOpen }: { id: string; onEnd: () => void; onOpen: Props["onOpen"] }) {
  const [text, setText] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });

  useEffect(() => {
    setText("");
    setSteps([]);
    const events = new EventSource(`/api/messages/${id}/events`);
    const finish = () => {
      events.close();
      end.current();
    };
    events.addEventListener("text", ({ data }) => setText((before) => before + JSON.parse(data)));
    events.addEventListener("step", ({ data }) => setSteps((before) => [...before, JSON.parse(data)]));
    events.addEventListener("end", finish);
    // Closed means the server refused it, so there is nothing to wait for.
    events.addEventListener("error", () => events.readyState === EventSource.CLOSED && finish());
    return () => events.close();
  }, [id]);

  return (
    <div aria-busy>
      <Words text={text} />
      <HowFound steps={steps} live onOpen={onOpen} />
      {steps.length === 0 && (
        <p role="status" className="text-muted">
          Reading your question
        </p>
      )}
    </div>
  );
}

const CiteContext = createContext<((number: number) => void) | undefined>(undefined);

function Citation({ number, children }: { number: number; children: ReactNode }) {
  const onCite = useContext(CiteContext);
  return (
    <button
      type="button"
      disabled={!onCite}
      aria-label={`Open passage ${number}`}
      onClick={() => onCite?.(number)}
      className="cite"
    >
      {children}
    </button>
  );
}

// Outside the component, so that a redraw keeps the same buttons and the keyboard's place.
const COMPONENTS: Components = {
  a({ href = "", children }) {
    const cited = href.match(/^#passage-(\d+)$/);
    if (cited) return <Citation number={Number(cited[1])}>{children}</Citation>;
    return (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-link">
        {children}
      </a>
    );
  },
  img: ({ alt }) => <span className="text-muted">{alt ? `[Picture: ${alt}]` : "[Picture]"}</span>,
};

/** Markdown from the model. Raw HTML stays text, and pictures from elsewhere are never loaded. */
function Words({ text, onCite }: { text: string; onCite?: (number: number) => void }) {
  return (
    <div className="prose">
      <CiteContext value={onCite}>
        <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
          {linkCitations(text)}
        </Markdown>
      </CiteContext>
    </div>
  );
}
