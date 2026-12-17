const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]+`)/;

/** Turns [1] into a link to passage 1, except in code, where it means something else. */
export function linkCitations(text: string) {
  return text
    .split(CODE)
    .map((part, i) => (i % 2 ? part : part.replace(/\[(\d{1,3})\](?!\()/g, "[$1](#passage-$1)")))
    .join("");
}

type Place = { heading: string[]; page_from: number | null; page_to: number | null };

/** Where in its document a passage is, such as "Termination › Notice, page 11". */
export function placeOf({ heading, page_from, page_to }: Place) {
  const pages =
    page_from && (page_to && page_to !== page_from ? `pages ${page_from}–${page_to}` : `page ${page_from}`);
  return [heading.join(" › "), pages].filter(Boolean).join(", ");
}
