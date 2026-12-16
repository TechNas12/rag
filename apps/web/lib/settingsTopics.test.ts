import { expect, test } from "vitest";
import type { SpaceSettings } from "./api";
import { isTopic, summaries } from "./settingsTopics";

const settings = {
  search: { mode: "auto", passages: 8 },
  answers: { style: "short", strict: true },
  documents: { chunk_tokens: 500 },
  media: { send_images: false },
} as unknown as SpaceSettings;

test("each topic says what it is set to", () => {
  expect(summaries("Flat", {}, settings)).toEqual({
    about: "Flat",
    models: "None chosen",
    search: "Auto, 8 passages",
    answers: "Short, documents only",
    documents: "500 tokens a passage",
    media: "Pictures stay on your server",
  });
});

test("only real topics open from an address", () => {
  expect(isTopic("models")).toBe(true);
  expect(isTopic("toString")).toBe(false);
});
