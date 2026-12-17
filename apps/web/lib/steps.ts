import type { Step } from "./api";

export type Considered = {
  passage_id: string;
  number: number | null;
  document_name: string;
  heading: string[];
  page_from: number | null;
  page_to: number | null;
  similarity: number | null;
  by_keyword: boolean;
  outcome: "chosen" | "below_relevance" | "below_cutoff";
};

type Details = {
  understood: { question: string; problem: string | null };
  mode: { chosen: "auto" | "quick" | "deep"; used: "quick" };
  searched: { meaning: number; keyword: number; merged: number };
  considered: { passages: Considered[] };
  sent: { passages: number; tokens: number; model: string; host: string };
  checked: {
    cited: number[];
    removed: number[];
    usage: { prompt_tokens?: number; completion_tokens?: number } | null;
  };
};

/** What was recorded at one step, if the answer got that far. */
export const detailOf = <Kind extends keyof Details>(steps: Step[], kind: Kind) =>
  steps.find((step) => step.kind === kind)?.detail as Details[Kind] | undefined;

/** What became of a passage. `cited` is null while the answer is still being written. */
export function fateOf({ number, outcome }: Considered, cited: number[] | null) {
  if (outcome === "below_relevance") return "Left out: not close enough to the question";
  if (outcome === "below_cutoff") return "Left out: others ranked higher";
  if (cited === null) return "Sent";
  return cited.includes(number!) ? `Sent, and cited as ${number}` : "Sent, but not cited";
}
