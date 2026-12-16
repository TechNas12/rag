export type Widths = { left: number; right: number };
export type Panel = keyof Widths;

// In pixels. The chat always keeps enough room to read in.
export const DEFAULT_WIDTHS: Widths = { left: 272, right: 352 };
const LIMITS = { left: { min: 200, max: 480 }, right: { min: 260, max: 720 } };
const CHAT = 400;
const GAPS = 48;
const SAVED_AS = "panel-widths";

/** How wide a panel may be in this window, next to the other one. */
export function limitsOf(panel: Panel, widths: Widths, windowWidth: number) {
  const other = widths[panel === "left" ? "right" : "left"];
  const { min, max } = LIMITS[panel];
  return { min, max: Math.max(min, Math.min(max, windowWidth - other - CHAT - GAPS)) };
}

export function resize(widths: Widths, panel: Panel, width: number, windowWidth: number): Widths {
  const { min, max } = limitsOf(panel, widths, windowWidth);
  return { ...widths, [panel]: Math.round(Math.min(max, Math.max(min, width))) };
}

/** The chosen widths, made to fit: in a smaller window the documents give way first. */
export function fit(widths: Widths, windowWidth: number): Widths {
  return resize(resize(widths, "right", widths.right, windowWidth), "left", widths.left, windowWidth);
}

export function readWidths(): Widths {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_AS) ?? "{}");
    const pick = (panel: Panel) => (Number.isFinite(saved?.[panel]) ? saved[panel] : DEFAULT_WIDTHS[panel]);
    return { left: pick("left"), right: pick("right") };
  } catch {
    return DEFAULT_WIDTHS; // storage is blocked or holds something else
  }
}

export function saveWidths(widths: Widths) {
  try {
    localStorage.setItem(SAVED_AS, JSON.stringify(widths));
  } catch {
    // The widths still work until the page is closed.
  }
}
