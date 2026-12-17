import { expect, test } from "vitest";
import { linkCitations, placeOf } from "./citations";

test("citations become links, but code and real links stay as they are", () => {
  expect(linkCitations("Two months [1][2].")).toBe("Two months [1](#passage-1)[2](#passage-2).");
  expect(linkCitations("`a[1]` [1](x)\n```\nb[2]\n``` [3]")).toBe("`a[1]` [1](x)\n```\nb[2]\n``` [3](#passage-3)");
  expect(linkCitations("```\nunfinished [1]")).toBe("```\nunfinished [1]");
});

test("a place names the heading and the pages it knows", () => {
  expect(placeOf({ heading: ["A", "B"], page_from: 3, page_to: 3 })).toBe("A › B, page 3");
  expect(placeOf({ heading: [], page_from: 3, page_to: 5 })).toBe("pages 3–5");
  expect(placeOf({ heading: ["A"], page_from: null, page_to: null })).toBe("A");
});
