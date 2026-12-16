import { expect, test, type Page } from "@playwright/test";
import { makeDocx, makePdf } from "./files";
import { ADMIN, DESKTOP, fitsTheScreen, PHONE, problems, signIn, watch } from "./helpers";

const LEASE = `<title>Lease</title><h1>Lease</h1><p>This is the lease of the flat.</p>
  <h1 style="break-before: page">Termination</h1>
  <p>The tenant must give two months of written notice before leaving.</p>
  <h1 style="break-before: page">Pets</h1><p>One small dog is allowed in the garden.</p>`;

/** A space that uses the provider spaces.spec.ts left behind. */
const makeSpace = (page: Page) =>
  page.evaluate(async () => {
    const send = async (method: string, path: string, body?: object) => {
      const headers = { "Content-Type": "application/json" };
      const reply = await fetch(`/api${path}`, { method, headers, body: body && JSON.stringify(body) });
      return reply.json();
    };
    const [provider] = await send("GET", "/connections");
    const space = await send("POST", "/spaces", { name: "Home papers" });
    const model = (name: string) => ({ connection_id: provider.id, model: name });
    const models = { chat: model("small-chat"), embedding: model("small-chat") };
    await send("PATCH", `/spaces/${space.id}`, { models });
  });

// Runs after spaces.spec.ts.
test("from a file to a cited answer", async ({ browser }) => {
  const context = await browser.newContext({ viewport: DESKTOP });
  const lease = await makePdf(await context.newPage(), LEASE);
  const page = watch(await context.newPage());
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  const ask = async (question: string) => {
    await page.getByLabel("Your question").fill(question);
    await page.getByLabel("Your question").press("Enter");
  };

  // The test provider poses as OpenAI, so that the app knows a better model to offer.
  await page.route("**/api/connections", async (route) => {
    const response = await route.fetch();
    const all = await response.json();
    await route.fulfill({ response, json: all.map((one: object) => ({ ...one, preset: "openai" })) });
  });

  await test.step("files that fail on a wrong model become ready with the right one", async () => {
    await page.goto("/login");
    await signIn(page, ADMIN.username, ADMIN.password);
    await expect(page.getByRole("heading", { name: "No spaces yet" })).toBeVisible();
    await makeSpace(page);
    await page.reload();
    await page.getByRole("link", { name: /^Home papers/ }).click();
    await expect(page.getByText("Add a document, then ask about it here.")).toBeVisible();
    await fitsTheScreen(page, "desktop-space-empty");
    await page.getByLabel(/^Add documents/).setInputFiles([
      { name: "lease.pdf", mimeType: "application/pdf", buffer: lease },
      {
        name: "garden rules.docx",
        mimeType: "application/octet-stream",
        buffer: makeDocx("Barbecue", ["A barbecue is allowed until nine in the evening."]),
      },
    ]);
    await expect(page.getByText(/Not an embedding model/)).toHaveCount(2, { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "small-chat can’t prepare documents" })).toBeVisible();
    await fitsTheScreen(page, "desktop-wrong-embedding");
    await button("Use text-embedding-3-small").click();
    await expect(page.getByText(/^Ready, /)).toHaveCount(2, { timeout: 30_000 });
    await expect(page.getByText("Papers about a flat: garden rules.docx and lease.pdf.")).toBeVisible();
    await fitsTheScreen(page, "desktop-space-documents");
    const summary = page.getByText("Papers about a flat:");
    const short = (await summary.boundingBox())!.height;
    await button("Show more").click();
    expect((await summary.boundingBox())!.height).toBeGreaterThan(short);
    await button("Show less").click();
    expect((await summary.boundingBox())!.height).toBe(short);
  });

  await test.step("panels can be dragged wider, and stay that way", async () => {
    const handle = page.getByRole("separator", { name: "Width of the documents" });
    const panel = page.getByRole("complementary", { name: "Documents" });
    const before = (await panel.boundingBox())!.width;
    const { x, y, width, height } = (await handle.boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x - 40, y + height / 2, { steps: 4 });
    await page.mouse.up();
    await page.mouse.move(600, 300);
    const wider = (await panel.boundingBox())!.width;
    expect(wider).toBeGreaterThan(before + 30);
    await page.reload();
    await expect(panel).toBeVisible();
    expect((await panel.boundingBox())!.width).toBe(wider);
    await handle.press("ArrowRight");
    expect((await panel.boundingBox())!.width).toBe(wider - 24);
    await handle.dblclick();
    expect((await panel.boundingBox())!.width).toBe(before);
    // The question box sits at the bottom of the window, with a conversation open or not.
    const box = (await page.getByLabel("Your question").boundingBox())!;
    expect(box.y + box.height).toBeGreaterThan(DESKTOP.height - 60);
  });

  await test.step("the same file isn't kept twice, and an unknown kind is refused", async () => {
    await page.getByLabel(/^Add documents/).setInputFiles([
      { name: "copy.pdf", mimeType: "application/pdf", buffer: lease },
      { name: "song.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("la") },
    ]);
    await expect(page.getByText("copy.pdf is already here, as lease.pdf.")).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: /\w/ })).toBeVisible();
    await button("Dismiss").click();
  });

  await test.step("an answer is written while its steps are shown", async () => {
    await ask("How much written notice must the tenant give?");
    await expect(page).toHaveURL(/\/chat\//);
    await expect(page.getByRole("link", { name: /^How much written notice/ })).toHaveAttribute("aria-current", "page");
    await expect(button("Stop")).toBeVisible();
    await expect(page.getByText("Sent to your provider")).toBeVisible();
    await expect(page.getByText("The documents say:")).toBeVisible();
    await expect(button("Ask")).toBeVisible();
    await expect(page.getByText("two months of written notice").first()).toBeVisible();
    await expect(page.getByText("[99]")).toHaveCount(0);
  });

  await test.step("the citation opens the passage, and the steps explain it", async () => {
    await button("Open passage 1").click();
    const passage = page.getByRole("complementary", { name: "Passage 1" });
    await expect(passage).toContainText("Termination, page 2");
    await page.waitForTimeout(400);
    await expect(passage.getByRole("blockquote")).toContainText("two months of written notice");
    await expect(passage.getByRole("link")).toHaveAttribute("href", /#page=2$/);
    await button(/^How this answer was found/).click();
    await expect(page.getByText("Sent, and cited as 1")).toBeVisible();
    await expect(page.getByText(/Took out \[99\]/)).toBeVisible();
    await fitsTheScreen(page, "desktop-answer");
    await page.keyboard.press("Escape");
    await expect(passage).toBeHidden();
    await expect(button("Open passage 1")).toBeFocused();
  });

  await test.step("a follow-up can be stopped, and everything is still there later", async () => {
    await ask("Is a barbecue allowed in the evening?");
    await expect(page.getByText("The documents say:")).toHaveCount(2);
    await button("Stop").click();
    await expect(page.getByText("You stopped this answer.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("You stopped this answer.")).toBeVisible();
    await expect(button("Open passage 1").first()).toBeVisible();
  });

  await test.step("everything fits a phone", async () => {
    await page.setViewportSize(PHONE);
    await button(/^How this answer was found/).first().click();
    await fitsTheScreen(page, "phone-answer");
    await button("Open passage 1").first().click();
    await expect(page.getByRole("complementary", { name: "Passage 1" })).toBeInViewport();
    await page.screenshot({ path: "test-results/shots/phone-passage.png" });
    await page.keyboard.press("Escape");
    await button(/^Documents$/).click();
    await expect(page.getByRole("complementary", { name: "Documents" })).toBeInViewport();
    await expect(page.getByText(/^Ready, /)).toHaveCount(2);
    await page.waitForTimeout(400); // until it has slid in, for the picture
    await fitsTheScreen(page, "phone-space-documents");
  });

  await test.step("a replacement takes over once it is ready", async () => {
    const buffer = makeDocx("Barbecue", ["A barbecue is never allowed."]);
    const file = { name: "new rules.docx", mimeType: "application/octet-stream", buffer };
    await page.getByLabel("Replace garden rules.docx").setInputFiles({ ...file, name: "song.mp3" });
    await expect(page.getByText(/^This kind of file can't be added/)).toBeVisible();
    await page.getByLabel("Replace garden rules.docx").setInputFiles(file);
    await expect(button(/^new rules\.docx.*Ready, /)).toBeVisible();
    // The open answer still names the old one among its steps, so look only at the panel.
    const panel = page.getByRole("complementary", { name: "Documents" });
    await expect(panel.getByRole("button", { name: /^garden rules\.docx/ })).toHaveCount(0);
    await expect(page.getByText("Papers about a flat: lease.pdf and new rules.docx.")).toBeVisible();
    await expect(page.getByText(/^Ready, /)).toHaveCount(2);
  });

  await test.step("an answer outlives its document", async () => {
    await button("Delete lease.pdf").click();
    await fitsTheScreen(page, "phone-delete-document");
    await button("Delete for good").click();
    await expect(page.getByText(/^Ready, /)).toHaveCount(1);
    await page.reload(); // the conversation on screen still has its link to the document
    await button("Open passage 1").first().click();
    await expect(page.getByText("This document has been deleted.")).toBeVisible();
  });

  await test.step("a deleted conversation is no longer shown", async () => {
    const address = page.url();
    await page.keyboard.press("Escape");
    await button("Conversations").click();
    await button(/^Delete “How much written notice/).click();
    await fitsTheScreen(page, "phone-delete-conversation");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByPlaceholder("Ask about your document")).toBeVisible();
    await expect(page.getByRole("link", { name: /^How much written notice/ })).toHaveCount(0);
    await page.goto(address);
    await expect(page.getByText("This conversation doesn't exist.")).toBeVisible();
  });

  expect(problems, "errors in the browser console").toEqual([]);
});
