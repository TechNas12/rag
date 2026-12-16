import type { ReactNode } from "react";
import type { Space } from "@/lib/api";
import type { ModelState } from "@/lib/route";

const DOTS = [[20, 30], [27, 24], [31, 33], [24, 39], [35, 27], [62, 22], [69, 28], [74, 20], [66, 34], [58, 58], [66, 64], [73, 57], [63, 70], [28, 66], [35, 72], [22, 73]];
const NET = [[20, 30], [20, 50], [20, 70], [48, 22], [48, 41], [48, 59], [48, 78], [76, 36], [76, 64]] as const;

/** Small versions of the four floors on the landing page. */
const ART = {
  documents: (
    <>
      <g transform="rotate(-8 34 52)"><rect x="18" y="27" width="32" height="44" rx="1.5" fill="#d9d6ca" /></g>
      <rect x="35" y="22" width="36" height="50" rx="1.5" fill="#f3f1ea" />
      <path d="M40 30h16M40 52h26M40 58h26M40 64h17" stroke="#b3b1a6" strokeWidth="2" />
      <rect x="38" y="36" width="30" height="10" fill="#c3dcc0" />
    </>
  ),
  embedding: (
    <>
      {DOTS.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3" fill={i > 8 && i < 13 ? "#c3dcc0" : "#8d968e"} />
      ))}
      <path d="M47 48 58 58M47 48 66 64" stroke="#e8f6e6" strokeWidth="1" />
      <circle cx="47" cy="48" r="4.5" fill="#fff" />
      <circle cx="47" cy="48" r="9" fill="none" stroke="#fff" strokeOpacity=".5" />
    </>
  ),
  reasoning: (
    <>
      <g stroke="#a3bba2" strokeOpacity=".45">
        {NET.slice(0, 3).flatMap((a) => NET.slice(3, 7).map((b) => <path key={`${a}-${b}`} d={`M${a} L${b}`} />))}
        {NET.slice(3, 7).flatMap((a) => NET.slice(7).map((b) => <path key={`${a}-${b}`} d={`M${a} L${b}`} />))}
      </g>
      {NET.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4.5" fill={[1, 4, 8].includes(i) ? "#e8f6e6" : "#7d9a7f"} />
      ))}
    </>
  ),
  answer: (
    <>
      <rect x="14" y="26" width="68" height="46" rx="5" fill="#20251f" stroke="#7d9a7f" />
      <path d="M22 37h44M22 45h50M22 53h26" stroke="#f1f1ef" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="53" y="49.5" width="7" height="7" rx="1.5" fill="#a3bba2" />
      <path d="M22 64h20M50 64h20" stroke="#7d9a7f" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
};

function Stop({ art, title, children, last }: { art: keyof typeof ART; title: string; children: ReactNode; last?: boolean }) {
  const wait = `${Object.keys(ART).indexOf(art) * 0.55}s`;
  return (
    <li className="relative flex gap-5 pb-9 last:pb-0 lg:block lg:pb-0">
      {!last && (
        <>
          <span
            aria-hidden
            className="thread top-20 bottom-0 left-10 w-0.5 lg:hidden"
            style={{ "--wait": wait } as React.CSSProperties}
          />
          <span
            aria-hidden
            className="thread top-12 right-0 left-24 hidden h-0.5 lg:block"
            style={{ "--way": "to right", "--from": "-100% 0", "--to": "100% 0", "--wait": wait } as React.CSSProperties}
          />
        </>
      )}
      <svg viewBox="0 0 96 96" aria-hidden className="panel relative size-20 shrink-0 rounded-2xl lg:size-24">
        {ART[art]}
      </svg>
      <div className="min-w-0 lg:mt-5 lg:pr-6">
        <h3 className="text-lg font-medium">{title}</h3>
        {children}
      </div>
    </li>
  );
}

export function ModelStatus({ status }: { status: ModelState }) {
  if (status.state === "missing") return <p className="text-alert">No model chosen</p>;
  const words = { works: "Works", unchecked: "Not checked yet", failed: "Failed its check" }[status.state];
  const look = { works: "text-sage", unchecked: "text-muted", failed: "text-alert" }[status.state];
  return (
    <>
      <p className="break-words text-soft">{status.model}</p>
      <p className={`flex items-center gap-2 text-sm ${look}`}>
        <span aria-hidden className="size-2 rounded-full bg-current" />
        {words}
      </p>
    </>
  );
}

const LENGTH = { short: "Short", balanced: "Balanced length", detailed: "Detailed" };

/** The way a question will go through this space, with the models the person chose. */
export function Route({
  space,
  chat,
  embedding,
  ready,
}: {
  space: Space;
  chat: ModelState;
  embedding: ModelState;
  ready: number;
}) {
  const { style = "balanced", strict = true } = space.settings.answers ?? {};
  return (
    <ol className="grid lg:grid-cols-4">
      <Stop art="documents" title="Your documents">
        <p className={ready ? "text-soft" : "text-muted"}>{ready ? `${ready} ready` : "None ready yet"}</p>
      </Stop>
      <Stop art="embedding" title="Embedding">
        <ModelStatus status={embedding} />
      </Stop>
      <Stop art="reasoning" title="LLM and reasoning">
        <ModelStatus status={chat} />
      </Stop>
      <Stop art="answer" title="Your answer" last>
        <p className="text-soft">{LENGTH[style]}</p>
        <p className="text-sm text-muted">
          {strict ? "Only from your documents" : "May use general knowledge"}
        </p>
      </Stop>
    </ol>
  );
}
