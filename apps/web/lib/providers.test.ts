import { expect, test } from "vitest";
import type { Connection } from "./api";
import { checksFor } from "./providers";

const none = { chat_model: null, embedding_model: null, transcription_model: null, vision_model: null };
const connection = (models: Partial<Connection>) => ({ ...none, ...models }) as Connection;

test("only chosen models are checked, and the answering model is checked twice", () => {
  expect(checksFor(connection({}))).toEqual([]);
  expect(checksFor(connection({ chat_model: "a", vision_model: "b" }))).toEqual(["chat", "tools", "vision"]);
});
