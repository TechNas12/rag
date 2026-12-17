import { afterEach, expect, test, vi } from "vitest";
import { uploadFile } from "./upload";

const SIZE = 10;
const now = () => Promise.resolve();

/** A server that keeps parts of 4 bytes, and can lose what `lose` names by its call number. */
function server(lose: Record<number, "request" | "reply"> = {}) {
  let kept = "";
  let calls = 0;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const lost = lose[++calls];
    if (lost === "request") throw new TypeError("offline");
    let reply = json({ id: "d", part_size: 4, received: kept.length });
    if (init?.method === "PUT") {
      if (Number(url.split("offset=")[1]) !== kept.length) {
        reply = json({ error: { code: "wrong_offset", message: "" } }, 409);
      } else {
        kept += await (init.body as Blob).text();
        reply = json({ id: "d", part_size: 4, received: kept.length });
      }
    } else if (url.endsWith("/finish")) {
      reply = json({ document: { id: "d" }, already_there: false });
    }
    if (lost === "reply") throw new TypeError("offline");
    return reply;
  });
  return { kept: () => kept };
}

const file = () => new File(["0123456789"], "a.txt");
afterEach(() => vi.unstubAllGlobals());

test("a file is sent in parts", async () => {
  const { kept } = server();
  const shares: number[] = [];
  await uploadFile("s", file(), (share) => shares.push(share), { wait: now });
  expect(kept()).toBe("0123456789");
  expect(shares).toEqual([4 / SIZE, 8 / SIZE, 1]);
});

test.each(["request", "reply"] as const)("a lost %s is made up for, without sending anything twice", async (what) => {
  const { kept } = server({ 3: what, 4: "request" });
  await uploadFile("s", file(), () => {}, { wait: now });
  expect(kept()).toBe("0123456789");
});

test("a refusal isn't tried again", async () => {
  const fetch = vi.fn(async () => new Response('{"error":{"code":"too_large","message":"Too big."}}', { status: 413 }));
  vi.stubGlobal("fetch", fetch);
  await expect(uploadFile("s", file(), () => {}, { wait: now })).rejects.toThrow("Too big.");
  expect(fetch).toHaveBeenCalledTimes(1);
});
