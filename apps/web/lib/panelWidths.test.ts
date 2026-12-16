import { expect, test, vi } from "vitest";
import { DEFAULT_WIDTHS, fit, readWidths, resize } from "./panelWidths";

test("a panel stays within its limits and leaves room for the chat", () => {
  expect(resize(DEFAULT_WIDTHS, "left", 300.4, 1600)).toEqual({ left: 300, right: 352 });
  expect(resize(DEFAULT_WIDTHS, "left", 20, 1600).left).toBe(200);
  expect(resize(DEFAULT_WIDTHS, "right", 5000, 2500).right).toBe(720);
  expect(resize(DEFAULT_WIDTHS, "right", 5000, 1280).right).toBe(1280 - 272 - 400 - 48);
});

test("saved widths shrink to fit the narrowest window that shows three panels", () => {
  const { left, right } = fit({ left: 480, right: 720 }, 1100);
  expect(left + right + 400 + 48).toBeLessThanOrEqual(1100);
  expect(fit(DEFAULT_WIDTHS, 1280)).toEqual(DEFAULT_WIDTHS);
});

test("nonsense in storage means the usual widths", () => {
  for (const saved of ["not json", "null", '{"left":"wide"}', null]) {
    vi.stubGlobal("localStorage", { getItem: () => saved });
    expect(readWidths()).toEqual(DEFAULT_WIDTHS);
  }
  vi.unstubAllGlobals();
});
