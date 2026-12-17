import { expect, test } from "@playwright/test";
import { ADMIN, DESKTOP, fitsTheScreen, PHONE, problems, signIn, watch } from "./helpers";

const KEY = "browser-test-key-1234"; // the one deploy/fake_provider.py accepts

// Runs after auth.spec.ts, which creates this account.
test("from a provider key to a space with its own settings", async ({ browser }) => {
  const context = await browser.newContext({ viewport: DESKTOP });
  const page = watch(await context.newPage());
  const bodies: string[] = [];
  page.on("response", async (response) => {
    if (response.url().includes("/api/")) bodies.push(await response.text().catch(() => ""));
  });
  const button = (name: string) => page.getByRole("button", { name, exact: true });

  await test.step("a space can exist before any provider", async () => {
    await page.goto("/login");
    await signIn(page, ADMIN.username, ADMIN.password);
    await page.getByRole("link", { name: "Create a space" }).click();
    await page.getByLabel("Name").fill("Flat");
    await page.getByLabel("What it’s for").fill("The lease, its amendments and the calls about them.");
    await fitsTheScreen(page, "desktop-new-space");
    await button("Create space").click();
    await expect(page.getByRole("heading", { name: "This space needs a model" })).toBeVisible();
  });

  await test.step("a wrong key is explained", async () => {
    await page.getByRole("main").getByRole("link", { name: "AI provider" }).click();
    await fitsTheScreen(page, "desktop-providers-empty");
    await page.getByLabel("Provider").selectOption("anthropic");
    await expect(page.getByText("claude-haiku-5-5").first()).toBeVisible();
    await expect(page.getByText("Not available here. Add another provider for this.")).toHaveCount(2);
    await page.getByLabel("Provider").selectOption("openai");
    await expect(page.getByText("text-embedding-3-small")).toBeVisible();
    await button("Use other models").click();
    await expect(page.getByLabel("Transcription model")).toHaveValue("gpt-transcribe");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await button("Copy prompt").click();
    await expect(page.getByText("Copied", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("models from OpenAI");
    await fitsTheScreen(page, "desktop-provider-models");
    await page.getByLabel("Provider").selectOption("custom");
    await expect(page.getByLabel("Transcription model")).toHaveValue("");
    await page.getByLabel("Name").fill("Home proxy");
    await page.getByLabel("Address").fill("http://provider:9000/v1");
    await page.getByLabel("Key").fill("wrong-key-0000");
    await page.getByLabel("Answering model").fill("small-chat");
    await button("Save provider").click();
    await button("Check models").click();
    await expect(page.getByText(/^Failed: The provider refused this key/).first()).toBeVisible();
  });

  await test.step("the right key passes its checks", async () => {
    await button("Edit Home proxy").click();
    await page.getByLabel("Embedding model").fill("embedder");
    await page.getByLabel("Transcription model").fill("listener");
    await page.getByLabel("Picture model").fill("small-chat");
    await page.getByLabel("New key").fill(KEY);
    await fitsTheScreen(page, "desktop-provider-edit");
    await button("Save").click();
    await button("Check models").click();
    await expect(page.getByText(/^Works:/)).toHaveCount(4);
    await expect(page.getByText(/^Failed: The model couldn't say/)).toBeVisible();
    await expect(page.getByText("key ending in 1234")).toBeVisible();
    await fitsTheScreen(page, "desktop-providers");
    await page.reload();
    await expect(page.getByText(/^Works:/)).toHaveCount(4);
  });

  await test.step("the space chooses its models and settings, and keeps them", async () => {
    await page.getByRole("link", { name: "Sourcebook" }).click();
    await page.getByRole("link", { name: /^Flat/ }).click();
    await page.getByRole("link", { name: "Space settings" }).click();
    const topic = (name: string) =>
      page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name: new RegExp(`^${name}`) }).click();
    await expect(button("Save changes")).toBeDisabled();
    await topic("Models");
    for (const role of ["Answers", "Embedding"]) {
      await page.getByRole("group", { name: role }).getByLabel("Provider").selectOption("Home proxy");
    }
    await expect(page.getByRole("group", { name: "Answers" }).getByLabel("Model")).toHaveValue("small-chat");
    await topic("Search");
    await page.getByText("Several steps, for harder questions.").click();
    await page.getByLabel("Passages sent to the AI").fill("12");
    await expect(page.getByText("Deep, 12 passages")).toBeVisible();
    await topic("Documents");
    await page.getByLabel("Marathi").check();
    await page.getByLabel("Passage length").fill("100");
    await page.getByLabel("Overlap").fill("90");
    await topic("Answers");
    await button("Save changes").click(); // opens the topic with the problem
    await expect(page.getByLabel("Overlap")).toHaveAccessibleDescription(/at most half/);
    await page.getByLabel("Overlap").fill("20");
    await topic("Search");
    await page.getByLabel("Least relevance").fill("500");
    await topic("Name and purpose");
    await button("Save changes").click(); // the browser's own check does, too
    await expect(page.getByLabel("Least relevance")).toBeFocused();
    await page.getByLabel("Least relevance").fill("0");
    await button("Save changes").click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();

    await page.reload(); // the address remembers the topic
    await expect(page.getByRole("radio", { name: /^Deep/ })).toBeChecked();
    await expect(page.getByLabel("Passages sent to the AI")).toHaveValue("12");
    await fitsTheScreen(page, "desktop-space-settings");
    await topic("Documents");
    await expect(page.getByLabel("Marathi")).toBeChecked();
    await fitsTheScreen(page, "desktop-settings-documents");
    await topic("Answers");
    await fitsTheScreen(page, "desktop-settings-answers");
    await topic("Models");
    await expect(page.getByRole("group", { name: "Embedding" }).getByLabel("Model")).toHaveValue("embedder");
    await fitsTheScreen(page, "desktop-settings-models");
  });

  await test.step("a provider in use can't be deleted", async () => {
    await page.getByRole("link", { name: "AI providers" }).click();
    await button("Delete Home proxy").click();
    await button("Delete for good").click();
    await expect(page.getByText("Choose other models first in: Flat.")).toBeVisible();
  });

  await test.step("everything fits a phone", async () => {
    await page.setViewportSize(PHONE);
    await page.reload();
    await expect(page.getByText(/^Works:/)).toHaveCount(4);
    await fitsTheScreen(page, "phone-providers");
    await page.goto("/spaces");
    await page.getByRole("link", { name: /^Flat/ }).click();
    await fitsTheScreen(page, "phone-space");
    await button("Add a document").click();
    await expect(page.getByText("Add documents", { exact: true })).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(button("Add a document")).toBeFocused();
    await button("Conversations").click();
    await page.getByRole("link", { name: "Space settings" }).click();
    await expect(page.getByRole("heading", { name: "Name and purpose" })).toBeVisible();
    await fitsTheScreen(page, "phone-space-settings");
  });

  await test.step("a deleted space is gone", async () => {
    await button("Delete Flat").click();
    await button("Delete for good").click();
    await expect(page.getByRole("heading", { name: "No spaces yet" })).toBeVisible();
  });

  expect(bodies.join("\n"), "the saved key came back").not.toContain(KEY);
  expect(problems, "errors in the browser console").toEqual([]);
});
