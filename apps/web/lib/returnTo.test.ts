import { afterEach, expect, test, vi } from "vitest";
import { safeReturnTo } from "./returnTo";

test.each([
  ["/admin", "/admin"],
  ["/account?x=1", "/account?x=1"],
  ["/spaces", "/spaces"],
  ["/", "/spaces"],
  [null, "/spaces"],
  ["", "/spaces"],
  ["https://evil.example", "/spaces"],
  ["//evil.example", "/spaces"],
  ["/\\evil.example", "/spaces"],
  ["/\t/evil.example", "/spaces"],
  ["javascript:alert(1)", "/spaces"],
  ["/.//evil.example/x", "/spaces"],
  ["/..//evil.example", "/spaces"],
  ["/a/..//evil.example", "/spaces"],
  ["/login", "/spaces"],
  ["/login?next=/admin", "/spaces"],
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
