import { expect, test } from "vitest";
import type { Connection } from "./api";
import { ABILITIES, checksFor, DEFAULTS, modelPrompt } from "./providers";

const none = { chat_model: null, embedding_model: null, transcription_model: null, vision_model: null };
const connection = (models: Partial<Connection>) => ({ ...none, ...models }) as Connection;

test("only chosen models are checked, and the answering model is checked twice", () => {
  expect(checksFor(connection({}))).toEqual([]);
  expect(checksFor(connection({ chat_model: "a", vision_model: "b" }))).toEqual(["chat", "tools", "vision"]);
});

test("a kind of model the provider doesn't offer is left out of its defaults", () => {
  expect(DEFAULTS.anthropic.embedding_model).toBeUndefined();
  expect(DEFAULTS.openai.embedding_model).toBe("text-embedding-3-small");
  expect(DEFAULTS.custom).toEqual({});
});

test("the prompt names the provider and asks for every kind of model", () => {
  const prompt = modelPrompt("Google Gemini");
  expect(prompt).toContain("Google Gemini");
  for (const { label } of ABILITIES) expect(prompt).toContain(label);
  expect(prompt).toContain("1024");
});
