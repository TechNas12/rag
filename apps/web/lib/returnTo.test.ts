import { afterEach, expect, test, vi } from "vitest";
import { safeReturnTo } from "./returnTo";

test.each([
  ["/admin", "/admin"],
  ["/account?x=1", "/account?x=1"],
  [null, "/"],
  ["", "/"],
  ["https://evil.example", "/"],
  ["//evil.example", "/"],
  ["/\\evil.example", "/"],
  ["/\t/evil.example", "/"],
  ["javascript:alert(1)", "/"],
  ["/.//evil.example/x", "/"],
  ["/..//evil.example", "/"],
  ["/a/..//evil.example", "/"],
  ["/login", "/"],
  ["/login?next=/admin", "/"],
])("safeReturnTo(%s) is %s", (input, expected) => {
  expect(safeReturnTo(input)).toBe(expected);
});

afterEach(() => vi.unstubAllGlobals());

test("works in browsers without URL.parse, such as Safari 17", () => {
  class OldURL extends URL {
    static parse = undefined as never;
  }
  vi.stubGlobal("URL", OldURL);
  expect(safeReturnTo("/admin")).toBe("/admin");
});
