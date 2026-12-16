"use client";

import type { KeyboardEvent, PointerEvent } from "react";
import { DEFAULT_WIDTHS, limitsOf, type Panel, type Widths } from "@/lib/panelWidths";

const STEP = 24;

/** The gap beside a side panel. Drag it, or use the arrow keys; a double click resets it. */
export function ResizeHandle({
  panel,
  label,
  widths,
  windowWidth,
  onResize,
}: {
  panel: Panel;
  label: string;
  widths: Widths;
  windowWidth: number;
  onResize: (width: number) => void;
}) {
  const { min, max } = limitsOf(panel, widths, windowWidth);
  const outward = panel === "left" ? 1 : -1; // moving right widens the left panel, and narrows the right one

  function drag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault(); // so that no text gets selected
    const handle = event.currentTarget;
    const { clientX: from, pointerId } = event;
    handle.focus();
    handle.setPointerCapture(pointerId);
    const move = ({ clientX }: globalThis.PointerEvent) => onResize(widths[panel] + (clientX - from) * outward);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", () => handle.removeEventListener("pointermove", move), {
      once: true,
    });
  }

  function press(event: KeyboardEvent) {
    const direction = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    onResize(widths[panel] + STEP * direction * outward);
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={widths[panel]}
      aria-valuemin={min}
      aria-valuemax={max}
      title="Drag to resize"
      onPointerDown={drag}
      onDoubleClick={() => onResize(DEFAULT_WIDTHS[panel])}
      onKeyDown={press}
      className="workspace-handle"
    />
  );
}
