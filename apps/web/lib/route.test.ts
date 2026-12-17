import { expect, test } from "vitest";
import type { Connection, Space } from "./api";
import { modelState } from "./route";

const space = (model?: string) =>
  ({ models: { chat: model ? { connection_id: "c", model } : null } }) as unknown as Space;
const connection = (ok?: boolean) =>
  ({
    id: "c",
    chat_model: "big",
    checks: ok === undefined ? {} : { chat: { ok, message: "No credit.", at: "" } },
  }) as unknown as Connection;

test("a space's model is only called working when that model passed its check", () => {
  expect(modelState(space(), [connection(true)], "chat")).toEqual({ state: "missing" });
  expect(modelState(space("big"), [connection()], "chat")).toEqual({ state: "unchecked", model: "big" });
  expect(modelState(space("big"), [connection(true)], "chat")).toEqual({ state: "works", model: "big" });
  expect(modelState(space("other"), [connection(true)], "chat")).toEqual({ state: "unchecked", model: "other" });
  expect(modelState(space("big"), [connection(false)], "chat")).toEqual({
    state: "failed",
    model: "big",
    message: "No credit.",
  });
});
