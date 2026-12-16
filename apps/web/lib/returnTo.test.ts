import { expect, test } from "vitest";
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
  ["/login", "/"],
  ["/login?next=/admin", "/"],
])("safeReturnTo(%s) is %s", (input, expected) => {
  expect(safeReturnTo(input)).toBe(expected);
});
