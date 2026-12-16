import type { Connection, Space } from "./api";
import type { Check, ModelField } from "./providers";

export type ModelState =
  | { state: "missing" }
  | { state: "unchecked" | "works"; model: string }
  | { state: "failed"; model: string; message: string };

const CHECKED: Record<"chat" | "embedding", { field: ModelField; check: Check }> = {
  chat: { field: "chat_model", check: "chat" },
  embedding: { field: "embedding_model", check: "embedding" },
};

/** Whether a space's model is known to work. A check counts only for the model it was run on. */
export function modelState(space: Space, connections: Connection[], role: "chat" | "embedding"): ModelState {
  const choice = space.models[role];
  if (!choice) return { state: "missing" };
  const { field, check } = CHECKED[role];
  const connection = connections.find(({ id }) => id === choice.connection_id);
  const result = connection?.[field] === choice.model ? connection.checks[check] : undefined;
  if (!result) return { state: "unchecked", model: choice.model };
  if (result.ok) return { state: "works", model: choice.model };
  return { state: "failed", model: choice.model, message: result.message };
}
