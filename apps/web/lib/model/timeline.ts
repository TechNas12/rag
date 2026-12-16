// The landing page's story as plain numbers. Scrolling moves one value, the moment, from 0 to END,
// and everything in the scene is worked out from it. That is why scrolling back plays it in reverse.

export const END = 13.8;

export const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const smooth = (t: number) => t * t * (3 - 2 * t);
/** How far through a step we are, from 0 to 1, eased at both ends. */
export const step = (moment: number, start: number, length: number) => smooth(clamp((moment - start) / length));

export interface Sentence {
  floor: 0 | 1 | 2 | 3;
  from: number;
  to: number;
  text: string;
}

export const SENTENCES: Sentence[] = [
  { floor: 0, from: 1.15, to: 2.05, text: "Your files come together in one space." },
  { floor: 0, from: 2.1, to: 3.25, text: "Chunking cuts each one into short passages." },
  { floor: 1, from: 3.75, to: 4.7, text: "Embedding turns every passage into a point." },
  { floor: 1, from: 4.75, to: 5.8, text: "Points that mean the same thing sit together." },
  { floor: 1, from: 5.85, to: 6.85, text: "You ask, “How much notice do I have to give?”" },
  { floor: 1, from: 6.9, to: 7.75, text: "The nearest passages light up." },
  { floor: 2, from: 8.3, to: 9.2, text: "Only those passages go to the AI." },
  { floor: 2, from: 9.25, to: 10.45, text: "It compares them, step by step." },
  { floor: 3, from: 10.95, to: 12.4, text: "Then it writes the answer, with its sources." },
];

/** Each word rises in turn, the sentence holds, then it leaves together. */
export function wordShown({ from, to }: Sentence, index: number, count: number, moment: number): number {
  const arrive = from + (index / count) * 0.22;
  return step(moment, arrive, 0.14) * (1 - step(moment, to - 0.14, 0.14));
}

interface Shot {
  at: number;
  /** 1 shows the whole tower, 0 a single floor. */
  all: number;
  floor: number;
  turn: number;
  lift: number;
}

// The camera never quite stops turning, so the model always reads as a solid thing.
const SHOTS: Shot[] = [
  { at: 0.2, all: 0, floor: 0, turn: -0.34, lift: 0.12 },
  { at: 1.2, all: 0, floor: 0, turn: -0.3, lift: 0.2 },
  { at: 3.15, all: 0, floor: 0, turn: 0.22, lift: 0.2 },
  { at: 4.0, all: 0, floor: 1, turn: 0.3, lift: 0.26 },
  { at: 7.65, all: 0, floor: 1, turn: -0.3, lift: 0.22 },
  { at: 8.5, all: 0, floor: 2, turn: -0.26, lift: 0.2 },
  { at: 10.4, all: 0, floor: 2, turn: 0.2, lift: 0.2 },
  { at: 11.15, all: 0, floor: 3, turn: 0.24, lift: 0.16 },
  { at: 12.35, all: 0, floor: 3, turn: -0.16, lift: 0.16 },
  { at: 13.3, all: 1, floor: 1.5, turn: -0.45, lift: 0.34 },
];

export function shotAt(moment: number): Omit<Shot, "at"> {
  const next = SHOTS.findIndex((shot) => moment < shot.at);
  if (next === 0) return SHOTS[0]!;
  if (next === -1) return SHOTS.at(-1)!;
  const a = SHOTS[next - 1]!;
  const b = SHOTS[next]!;
  const raw = (moment - a.at) / (b.at - a.at);
  // Eased when travelling, steady when only turning on one floor.
  const t = a.floor === b.floor && a.all === b.all ? raw : smooth(raw);
  const mix = (key: keyof Shot) => a[key] + (b[key] - a[key]) * t;
  return { all: mix("all"), floor: mix("floor"), turn: mix("turn"), lift: mix("lift") };
}

/** With reduced motion the page shows finished moments and nothing in between. */
const STOPS = [0, 1.7, 2.95, 4.5, 5.6, 6.6, 7.5, 9, 10.2, 12.2, END];
export const nearestStop = (moment: number) =>
  STOPS.reduce((best, stop) => (Math.abs(stop - moment) < Math.abs(best - moment) ? stop : best));
