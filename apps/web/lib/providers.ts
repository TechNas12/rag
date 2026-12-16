import type { Connection } from "./api";

export const PRESETS = {
  openrouter: "OpenRouter",
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Google Gemini",
  custom: "Another OpenAI-compatible address",
} as const;

export type Preset = keyof typeof PRESETS;
export type Check = "chat" | "tools" | "embedding" | "transcription" | "vision";
export type ModelField = "chat_model" | "embedding_model" | "transcription_model" | "vision_model";

/** What a connection can do, and the checks that prove it. */
export const ABILITIES: { field: ModelField; label: string; hint: string; checks: Check[] }[] = [
  {
    field: "chat_model",
    label: "Answering model",
    hint: "Reads the passages and writes the answer.",
    checks: ["chat", "tools"],
  },
  {
    field: "embedding_model",
    label: "Embedding model",
    hint: "Turns passages into points, so they can be found by meaning. It must be able to give 1,024 numbers.",
    checks: ["embedding"],
  },
  {
    field: "transcription_model",
    label: "Transcription model",
    hint: "Turns recordings into text.",
    checks: ["transcription"],
  },
  {
    field: "vision_model",
    label: "Picture model",
    hint: "Describes images. A space uses it only if you allow that.",
    checks: ["vision"],
  },
];

/** The checks worth running: those whose model has been chosen. */
export const checksFor = (connection: Connection): Check[] =>
  ABILITIES.filter(({ field }) => connection[field]).flatMap(({ checks }) => checks);
