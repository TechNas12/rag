import { expect, test } from "vitest";
import { readSettings } from "./spaceForm";

test("the form is read into the groups the API expects", () => {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    mode: "deep", keyword_share: "30", passages: "12", rerank: "on", min_relevance: "0",
    max_steps: "6", time_limit: "60", token_limit: "60000",
    style: "short", language: "", instructions: "Be brief.", history: "10",
    strategy: "auto", chunk_tokens: "500", chunk_overlap: "50", keyword_language: "english",
    max_frames: "60", keep_originals: "on",
  })) form.set(name, value);
  form.append("scan_languages", "eng");
  form.append("scan_languages", "mar");

  expect(readSettings(form)).toEqual({
    search: { mode: "deep", keyword_share: 30, passages: 12, rerank: true, min_relevance: 0 },
    deep: { max_steps: 6, time_limit: 60, token_limit: 60000 },
    answers: { strict: false, style: "short", language: "", instructions: "Be brief.", history: 10 },
    documents: {
      strategy: "auto", chunk_tokens: 500, chunk_overlap: 50,
      scan_languages: ["eng", "mar"], keyword_language: "english",
    },
    media: { send_images: false, max_frames: 60, keep_originals: true },
  });
});
