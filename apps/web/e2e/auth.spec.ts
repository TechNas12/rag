import { expect, test, type Page } from "@playwright/test";

// One journey, because it starts from a server with no accounts.
// The admin uses a computer and the second person a phone.
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const ADMIN = { username: "asha", email: "asha@example.com", password: "correct horse battery" };
const GUEST = { username: "ravi", email: "ravi@example.com", password: "another long password" };

const problems: string[] = [];

/** Browsers log every 4xx reply as an error. The API's refusals are expected here. */
function watch(page: Page) {
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
      problems.push(message.text());
    }
  });
  page.on("pageerror", (error) => problems.push(error.message));
  return page;
}

async function fitsTheScreen(page: Page, name: string) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(extra, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/shots/${name}.png`, fullPage: true });
}

async function signIn(page: Page, identifier: string, password: string) {
  await page.getByLabel("Username or email").fill(identifier);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function signUp(page: Page, person: typeof ADMIN) {
  await page.getByLabel("Username").fill(person.username);
  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password").fill(person.password);
  await page.getByRole("button", { name: "Create account" }).click();
}

test("accounts, from an empty server to a second person", async ({ browser }) => {
  const desktop = await browser.newContext({
    viewport: DESKTOP,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const admin = watch(await desktop.newPage());
  const phone = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
  const guest = watch(await phone.newPage());
  const home = (page: Page) => page.getByRole("heading", { name: "No spaces yet" });

  await test.step("anyone can read the landing page", async () => {
    for (const [page, size] of [[admin, "desktop"], [guest, "phone"]] as const) {
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      for (const step of ["Your documents", "Embedding", "LLM and reasoning", "Your answer"]) {
        await expect(page.getByRole("heading", { level: 2, name: step })).toBeAttached();
      }
      await fitsTheScreen(page, `${size}-landing`);
    }
  });

  await test.step("the first person creates the admin account", async () => {
    await admin.getByRole("link", { name: "Open your spaces" }).first().click();
    await expect(admin).toHaveURL(/\/signup$/);
    await expect(admin.getByText("This is the first account")).toBeVisible();
    await fitsTheScreen(admin, "desktop-signup");
    await signUp(admin, { ...ADMIN, username: "a!" });
    await expect(admin.getByLabel("Username")).toHaveAccessibleDescription(/3 to 32 letters/);
    await signUp(admin, ADMIN);
    await expect(admin).toHaveURL(/\/spaces$/);
    await expect(home(admin)).toBeVisible();
    await fitsTheScreen(admin, "desktop-home");
  });

  await test.step("they sign out, then sign in by email", async () => {
    await admin.getByRole("link", { name: ADMIN.username }).click();
    await admin.getByRole("button", { name: "Sign out" }).click();
    await expect(admin).toHaveURL(/\/login$/);
    await signIn(admin, ADMIN.email, "not the password");
    await expect(admin.getByText("That username or password isn't right.")).toBeVisible();
    await fitsTheScreen(admin, "desktop-login-error");
    await signIn(admin, ADMIN.email, ADMIN.password);
    await expect(home(admin)).toBeVisible();
  });

  await test.step("spaces need a sign-in, then open for that person", async () => {
    await guest.goto("/spaces");
    await expect(guest).toHaveURL(/\/(login\?next=%2Fspaces|login)$/);
    await admin.goto("/");
    await expect(admin.getByRole("link", { name: "Sign in" })).toHaveCount(0);
    await admin.getByRole("link", { name: "Open your spaces" }).first().click();
    await expect(home(admin)).toBeVisible();
  });

  let inviteLink = "";
  await test.step("they create an invite and copy it", async () => {
    await admin.getByRole("link", { name: "People" }).click();
    await admin.getByRole("button", { name: "Create invite link" }).click();
    await admin.getByRole("button", { name: "Copy link" }).click();
    await expect(admin.getByText("Copied")).toBeVisible();
    inviteLink = await admin.evaluate(() => navigator.clipboard.readText());
    expect(inviteLink).toContain("/signup#invite=");
    await fitsTheScreen(admin, "desktop-people");
  });

  await test.step("without the invite, nobody else can join", async () => {
    await guest.goto("/signup");
    await expect(guest.getByRole("heading", { name: "You need an invite" })).toBeVisible();
    await fitsTheScreen(guest, "phone-closed");
  });

  await test.step("the second person joins and has no admin pages", async () => {
    // Opened in the tab that just said "You need an invite", so only the part after # changes.
    await guest.goto(inviteLink);
    await expect(guest.getByRole("heading", { name: "Create your account" })).toBeVisible();
    await fitsTheScreen(guest, "phone-signup");
    await signUp(guest, { ...GUEST, username: ADMIN.username });
    await expect(guest.getByLabel("Username")).toHaveAccessibleDescription(/taken|already/);
    await signUp(guest, GUEST);
    await expect(home(guest)).toBeVisible();
    await expect(guest.getByRole("link", { name: "People" })).toHaveCount(0);
    await fitsTheScreen(guest, "phone-home");
    await guest.goto("/admin");
    await expect(guest.getByText("Only the admin can manage people.")).toBeVisible();
  });

  let resetLink = "";
  await test.step("the admin makes a reset link", async () => {
    await admin.reload();
    await admin.getByRole("button", { name: "Create reset link for ravi" }).click();
    resetLink = await admin.getByLabel("Password reset link for ravi").inputValue();
    await admin.setViewportSize(PHONE);
    await fitsTheScreen(admin, "phone-people");
  });

  await test.step("using it ends the phone's session, which returns to the same page", async () => {
    const other = watch(await (await browser.newContext({ viewport: PHONE })).newPage());
    await other.goto(resetLink);
    await other.getByLabel("New password").fill("a brand new password");
    await fitsTheScreen(other, "phone-reset");
    await other.getByRole("button", { name: "Change password" }).click();
    await expect(other.getByRole("heading", { name: "Password changed" })).toBeVisible();

    await guest.goto("/account");
    await expect(guest).toHaveURL(/\/login\?next=%2Faccount$/);
    await fitsTheScreen(guest, "phone-login");
    await signIn(guest, " Ravi ", "a brand new password");
    await expect(guest).toHaveURL(/\/account$/);
  });

  await test.step("the second person changes their own password", async () => {
    await guest.getByLabel("Current password").fill("wrong wrong wrong");
    await guest.getByLabel("New password").fill("yet another password");
    await guest.getByRole("button", { name: "Change password" }).click();
    await expect(guest.getByLabel("Current password")).toHaveAccessibleDescription(/isn't right/);
    await guest.getByLabel("Current password").fill("a brand new password");
    await guest.getByRole("button", { name: "Change password" }).click();
    await expect(guest.getByText("Password changed.")).toBeVisible();
    await fitsTheScreen(guest, "phone-account");
  });

  expect(problems, "errors in the browser console").toEqual([]);
});
