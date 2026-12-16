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

/**
 * Good low-cost choices, checked against each provider's own documentation on 2026-12-16.
 * A kind that's missing isn't offered through that provider's OpenAI-compatible address.
 * Embedding models must be able to give 1,024 numbers.
 */
export const DEFAULTS: Record<Preset, Partial<Record<ModelField, string>>> = {
  openrouter: {
    chat_model: "anthropic/claude-haiku-5.5",
    embedding_model: "baai/bge-m3",
    transcription_model: "openai/gpt-transcribe",
    vision_model: "anthropic/claude-haiku-5.5",
  },
  openai: {
    chat_model: "gpt-6-luna",
    embedding_model: "text-embedding-3-small",
    transcription_model: "gpt-transcribe",
    vision_model: "gpt-6-luna",
  },
  anthropic: { chat_model: "claude-haiku-5-5", vision_model: "claude-haiku-5-5" },
  gemini: {
    chat_model: "gemini-3.5-flash-lite",
    embedding_model: "gemini-embedding-001",
    vision_model: "gemini-3.5-flash-lite",
  },
  custom: {},
};

/** For pasting into any AI chat, to find out which model names to type. */
export const modelPrompt = (provider: string) => `I'm setting up an app that answers questions about my own documents. It calls models from ${provider} through an OpenAI-compatible API. Recommend models for these four jobs:

1. Answering model: reads passages from my documents and writes an answer that cites them. It must work with /chat/completions and support tool calling.
2. Embedding model: turns passages into vectors for search. It must work with /embeddings and return exactly 1024 dimensions, either by default or through the "dimensions" setting.
3. Transcription model: turns audio recordings into text. It must work with /audio/transcriptions.
4. Picture model: describes photos, charts and scanned pages. It must accept images in /chat/completions.

For each job give me one low-cost choice and one higher-quality choice, with the exact model ID to type, its current price and one sentence on why.

Check ${provider}'s current model list and documentation instead of relying on memory, and leave out models that are retired or about to be. If ${provider} has no suitable model for a job, say so and don't guess. My documents may be in more than one language.`;

/** The checks worth running: those whose model has been chosen. */
export const checksFor = (connection: Connection): Check[] =>
  ABILITIES.filter(({ field }) => connection[field]).flatMap(({ checks }) => checks);
