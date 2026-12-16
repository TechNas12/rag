"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Model } from "@/lib/model/scene";
import { clamp, END, SENTENCES, step } from "@/lib/model/timeline";

const FLOORS = ["Your documents", "Embedding", "LLM and reasoning", "Your answer"];

/** Without one the browser draws 3D on the processor, far too slowly to scroll through. */
function hasGraphicsCard() {
  const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const driver = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|basic render/i.test(driver);
}

/** A headline with a gap in the middle that the model fills. */
function Split({ left, right, children }: { left: string; right: string; children: ReactNode }) {
  return (
    <div className="split">
      <h2 className="contents">
        <span className="split-left">{left} </span>
        <span className="split-right">{right}</span>
      </h2>
      <div className="split-more">{children}</div>
    </div>
  );
}

/**
 * The landing page's story: one 3D scene that scrolling plays forwards and backwards. Its sentences
 * stand inside the scene. The same words are here as text for screen readers, and for browsers that
 * can't show 3D quickly, where they appear as an ordinary page.
 */
export function Story({ opening, closing }: { opening: ReactNode; closing: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const first = useRef<HTMLDivElement>(null);
  const final = useRef<HTMLDivElement>(null);
  const model = useRef<Model>(null);
  const grabbedAt = useRef<number>(null);
  const [state, setState] = useState<"loading" | "ready" | "flat">("loading");
  const [moving, setMoving] = useState(true);

  useEffect(() => {
    // Held here, because React empties the refs a moment before it stops the model, and the model
    // may still draw once in between.
    const page = root.current!;
    const surface = canvas.current!;
    const opening = first.current!;
    const closing = final.current!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let gone = false;
    let cleanUp = () => {};

    /** Moves the page's own words in step with the model. */
    function onMoment(moment: number) {
      const leaving = step(moment, 0.25, 0.6);
      const arriving = step(moment, 12.95, 0.6);
      opening.style.setProperty("--apart", String(leaving));
      closing.style.setProperty("--apart", String(1 - arriving));
      // Words that can't be seen can't be clicked or tabbed to either.
      opening.inert = leaving > 0.5;
      closing.inert = arriving < 0.5;
    }

    async function begin() {
      if (!hasGraphicsCard()) throw new Error("no fast WebGL 2");
      // Loaded after the page, because it is far larger than the rest of it.
      const { createModel } = await import("@/lib/model/scene");
      const made = await createModel(surface, { calm, onMoment });
      if (gone) return made.dispose();
      model.current = made;
      const follow = () => {
        const box = page.getBoundingClientRect();
        made.setMoment(clamp(-box.top / (box.height - innerHeight)) * END);
      };
      const resized = new ResizeObserver(() => {
        made.resize();
        follow();
      });
      const seen = new IntersectionObserver((entries) => made.setVisible(entries.at(-1)!.isIntersecting));
      resized.observe(surface.parentElement!);
      seen.observe(surface);
      addEventListener("scroll", follow, { passive: true });
      follow();
      setMoving(!calm);
      setState("ready");
      cleanUp = () => {
        resized.disconnect();
        seen.disconnect();
        removeEventListener("scroll", follow);
        made.dispose();
        model.current = null;
      };
    }
    begin().catch(() => !gone && setState("flat"));

    return () => {
      gone = true;
      cleanUp();
    };
  }, []);

  function drag(event: PointerEvent) {
    if (grabbedAt.current === null) return;
    model.current?.turn((grabbedAt.current - event.clientX) * 0.006);
    grabbedAt.current = event.clientX;
  }
  const letGo = () => {
    grabbedAt.current = null;
  };

  const flat = state === "flat";
  return (
    <div ref={root} className={flat ? "" : "relative h-[1150svh]"}>
      <div className={flat ? "relative h-svh" : "sticky top-0 h-svh overflow-hidden"}>
        <div ref={first} className="amid pointer-events-none absolute inset-0 z-10">
          <h1>
            <span className="amid-left">Ask your own </span>
            <span className="amid-right">documents</span>
          </h1>
          <div className="amid-more">{opening}</div>
        </div>
        {!flat && (
          <>
            <div ref={final} inert className="absolute inset-0 [--apart:1] [--letters:6.8]">
              <Split left="Every answer" right="shows its page">
                {closing}
              </Split>
            </div>
            <canvas
              ref={canvas}
              aria-hidden
              onPointerDown={(event) => {
                grabbedAt.current = event.clientX;
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={drag}
              onPointerUp={letGo}
              onPointerCancel={letGo}
              className="absolute inset-0 size-full cursor-grab touch-pan-y active:cursor-grabbing"
            />
          </>
        )}
        {state === "ready" && (
          <button
            type="button"
            onClick={() => {
              model.current?.setMoving(!moving);
              setMoving(!moving);
            }}
            aria-label={moving ? "Pause motion" : "Play motion"}
            className="absolute right-4 bottom-4 z-20 flex size-11 items-center justify-center rounded-lg bg-black/60 text-soft hover:text-ink sm:right-8"
          >
            <svg viewBox="0 0 16 16" className="size-4 fill-current" aria-hidden>
              <path d={moving ? "M3 2h3.5v12H3zM9.5 2H13v12H9.5z" : "M4 2l9 6-9 6z"} />
            </svg>
          </button>
        )}
      </div>

      <ol className={flat ? "mx-auto grid max-w-[1320px] gap-12 px-6 pb-24 sm:grid-cols-2 sm:px-10" : "sr-only"}>
        {FLOORS.map((name, floor) => (
          <li key={name}>
            <h2 className="mb-3 text-3xl">{name}</h2>
            <p className="text-lg text-soft">
              {SENTENCES.filter((sentence) => sentence.floor === floor)
                .map((sentence) => sentence.text)
                .join(" ")}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
