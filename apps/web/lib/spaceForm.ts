import type { SpaceSettings } from "./api";

type Form = { get(name: string): unknown; getAll(name: string): unknown[] };

/** Reads the settings form. Every control is named after its setting, and no two share a name. */
export function readSettings(form: Form): SpaceSettings {
  const text = (name: string) => String(form.get(name) ?? "");
  const number = (name: string) => Number(form.get(name));
  const on = (name: string) => form.get(name) === "on";
  return {
    search: {
      mode: text("mode"),
      keyword_share: number("keyword_share"),
      passages: number("passages"),
      rerank: on("rerank"),
      min_relevance: number("min_relevance"),
    },
    deep: {
      max_steps: number("max_steps"),
      time_limit: number("time_limit"),
      token_limit: number("token_limit"),
    },
    answers: {
      strict: on("strict"),
      style: text("style"),
      language: text("language"),
      instructions: text("instructions"),
      history: number("history"),
    },
    documents: {
      strategy: text("strategy"),
      chunk_tokens: number("chunk_tokens"),
      chunk_overlap: number("chunk_overlap"),
      scan_languages: form.getAll("scan_languages"),
      keyword_language: text("keyword_language"),
    },
    media: {
      send_images: on("send_images"),
      max_frames: number("max_frames"),
      keep_originals: on("keep_originals"),
    },
    // The API checks every value again, and refuses what it doesn't know.
  } as SpaceSettings;
}
