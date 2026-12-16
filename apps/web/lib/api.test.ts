import { afterEach, expect, test, vi } from "vitest";
import { api } from "./api";

afterEach(() => vi.unstubAllGlobals());

const reply = (status: number, body: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));

function at(pathname: string, search = "") {
  const assign = vi.fn();
  vi.stubGlobal("location", { pathname, search, assign });
  return assign;
}

test("api turns an error body into ApiError", async () => {
  reply(403, { error: { code: "invite_required", message: "Ask for an invite." } });
  await expect(api("/auth/signup")).rejects.toMatchObject({
    code: "invite_required",
    message: "Ask for an invite.",
    status: 403,
  });
});

test("api gives a readable message when the server is unreachable", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
  await expect(api("/auth/me")).rejects.toMatchObject({ code: "unreachable" });
});

test("api copes with an error that isn't JSON", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("<h1>Bad gateway</h1>", { status: 502 })));
  await expect(api("/auth/me")).rejects.toMatchObject({ code: "unreachable", status: 502 });
});

test("api returns nothing for an empty reply", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
  await expect(api("/auth/logout", { method: "POST" })).resolves.toBeUndefined();
});

test("an ended session sends you to sign in, and back afterwards", async () => {
  const assign = at("/account", "?x=1");
  reply(401, { error: { code: "not_signed_in", message: "Sign in." } });
  await expect(api("/auth/me")).rejects.toMatchObject({ status: 401 });
  expect(assign).toHaveBeenCalledWith("/login?next=%2Faccount%3Fx%3D1");
});

test("a wrong password on the sign-in page doesn't reload it", async () => {
  const assign = at("/login");
  reply(401, { error: { code: "bad_credentials", message: "Wrong." } });
  await expect(api("/auth/login")).rejects.toMatchObject({ code: "bad_credentials" });
  expect(assign).not.toHaveBeenCalled();
});
