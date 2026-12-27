// The real desktop app, built with `npm run build:desktop`, driven through WebView2's
// DevTools protocol (Windows only). Run with `npm run test:desktop`.
// The app runs on a temporary data file ($CARNET_DATA), never on the real one.
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium, expect, test } from "@playwright/test";

const EXE =
  process.env.CARNET_DESKTOP_EXE ??
  fileURLToPath(new URL("../../src-tauri/target/release/carnet-de-kamas.exe", import.meta.url));
const DEVTOOLS_PORT = 9339;
const DEVTOOLS = `http://127.0.0.1:${DEVTOOLS_PORT}`;
const DEVTOOLS_ARGUMENT = `--remote-debugging-port=${DEVTOOLS_PORT}`;
/**
 * GitHub's Windows machines run everything as administrator, and WebView2 then ignores its
 * environment variables: it only takes extra arguments from this machine-wide key, one value
 * per app. https://learn.microsoft.com/microsoft-edge/webview2/concepts/security
 */
const WEBVIEW2_ARGUMENTS_KEY = "HKLM\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments";
/** Only on CI's throwaway machines: a PC's settings are never touched. */
const USES_MACHINE_KEY = process.platform === "win32" && Boolean(process.env.CI);
const run = promisify(execFile);
/** Where Tauri serves the app on Windows. */
const APP_URL = "http://tauri.localhost/";

test.describe.configure({ mode: "serial" });
test.skip(process.platform !== "win32", "WebView2's DevTools protocol is only available on Windows");

/** @type {import("node:child_process").ChildProcess} */ let app;
/** @type {import("@playwright/test").Browser} */ let browser;
/** @type {import("@playwright/test").Page} */ let page;
let dir = "";
let dataFile = "";

const stored = {
  version: 1,
  trades: {
    s001: { date: "2026-01-10", item: "Kokulte", cat: "resale", cost: 1000, expected: 2000, sold: false },
  },
  prices: {},
};

test.beforeAll(async () => {
  await access(EXE).catch(() => {
    throw new Error(`${EXE} not found: run "npm run build:desktop" first`);
  });
  dir = await mkdtemp(join(tmpdir(), "carnet-desktop-"));
  dataFile = join(dir, "carnet.json");
  await writeFile(dataFile, JSON.stringify(stored));
  if (USES_MACHINE_KEY) {
    await run("reg", ["add", WEBVIEW2_ARGUMENTS_KEY, "/v", basename(EXE), "/d", DEVTOOLS_ARGUMENT, "/f"]);
  }
  await startApp();
});

test.afterAll(async () => {
  await browser?.close();
  app?.kill();
  if (USES_MACHINE_KEY) await run("reg", ["delete", WEBVIEW2_ARGUMENTS_KEY, "/v", basename(EXE), "/f"]);
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** Starts the app on the temporary data file, and connects to its page. */
async function startApp() {
  app = spawn(EXE, [], {
    env: {
      ...process.env,
      CARNET_DATA: dataFile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: DEVTOOLS_ARGUMENT,
    },
    stdio: "ignore",
  });
  let exited = null;
  app.on("exit", (code, signal) => (exited = { code, signal }));
  // The window starts on about:blank, then loads the app. Connect only once the app's page
  // exists: a page attached before that navigation is not usable afterwards. A first start
  // on a fresh machine (WebView2 setting up its profile) can take a while.
  await expect(async () => {
    if (exited) throw new Error(`the app exited before showing its page: ${JSON.stringify(exited)}`);
    const targets = await (await fetch(`${DEVTOOLS}/json/list`)).json();
    expect(targets.some((target) => target.type === "page" && target.url.startsWith(APP_URL))).toBe(true);
  }).toPass({ timeout: 60_000 });
  browser = await chromium.connectOverCDP(DEVTOOLS);
  page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => candidate.url().startsWith(APP_URL));
}

/** Closes the app, and waits until its web engine has stopped too, so it can be started again. */
async function stopApp() {
  await browser.close();
  const exited = once(app, "exit");
  app.kill();
  await exited;
  await expect(async () => {
    const answers = await fetch(`${DEVTOOLS}/json/list`).then(
      () => true,
      () => false,
    );
    expect(answers).toBe(false);
  }).toPass({ timeout: 30_000 });
}

test("opens on the data file, says where it is, and backs it up", async () => {
  await expect(page.locator("#c-all")).toHaveText("1");
  await expect(page.locator("#status")).toBeEmpty(); // no warning
  await expect(page.locator("h1")).toHaveAttribute("title", `Fichier de données : ${dataFile}`);
  await expect(page.locator(".open-row")).toContainText("Kokulte");
  await access(join(dir, "carnet.backup.json"));
});

test("saves a new trade to the data file", async () => {
  await page.fill("#f-item", "Gelano");
  await page.keyboard.press("Escape");
  await page.click('#f-cat button[data-v="resale"]');
  await page.fill("#f-cost", "100k + 20k");
  await page.fill("#f-exp", "200k");
  await page.selectOption("#f-tax", "2");
  await page.click("#f-submit");
  await expect(page.locator(".toast")).toContainText("Gelano ajouté");
  await expect(page.locator("#c-all")).toHaveText("2");

  const saved = JSON.parse(await readFile(dataFile, "utf8"));
  const gelano = Object.values(saved.trades).find((doc) => doc.item === "Gelano");
  expect(gelano).toMatchObject({ cost: 120000, expected: 200000, hdvTax: 2, schemaVersion: 1 });
  expect(saved.trades.s001.item).toBe("Kokulte");
});

test("keeps the FM sessions of an item after a restart", async () => {
  // Looked up again each time: the page is another one after the restart.
  const row = () => page.locator(".open-row", { hasText: "Gelano" });
  const fm = () => row().getByRole("button", { name: "FM", exact: true });
  for (const [day, cost] of [
    ["2026-01-12", "350k"],
    ["2026-01-14", "480k"],
  ]) {
    await fm().click();
    await page.fill("#m-date", day);
    await page.fill("#m-cost", cost);
    await page.press("#m-cost", "Enter");
    await expect(page.locator(".forge")).toHaveCount(0);
  }
  await expect(row().locator(".fm")).toHaveText(/830\sk/);

  await stopApp();
  await startApp();
  await expect(page.locator("#c-all")).toHaveText("2");
  await fm().click();
  await expect(page.locator(".forge li")).toHaveText([/12\/01\/26\s*350\s000/, /14\/01\/26\s*480\s000/]);
  const saved = JSON.parse(await readFile(dataFile, "utf8"));
  const gelano = Object.values(saved.trades).find((doc) => doc.item === "Gelano");
  expect(gelano).toMatchObject({ cost: 950000, runes: 830000 });
});

test("removes an FM session, and puts it back with the investment as it was", async () => {
  // The sessions are still open from the test before.
  const investment = async () => {
    const saved = JSON.parse(await readFile(dataFile, "utf8"));
    return Object.values(saved.trades).find((doc) => doc.item === "Gelano").cost;
  };
  await page.locator(".forge li").nth(1).getByRole("button").click();
  await expect(page.locator(".forge li")).toHaveCount(1);
  await expect.poll(investment).toBe(470000);
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".forge li")).toHaveCount(2);
  await expect.poll(investment).toBe(950000);
});

test("uses the fonts shipped with the app", async () => {
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() =>
    ["400 16px Barlow", "600 16px Barlow", "600 16px 'Barlow Condensed'"].every((font) => document.fonts.check(font)),
  );
  expect(loaded).toBe(true);
});

test("starts without any console message (nothing blocked by the security policy)", async () => {
  const messages = [];
  page.on("console", (message) => messages.push(`${message.type()}: ${message.text()}`));
  page.on("pageerror", (error) => messages.push(`page error: ${error.message}`));
  await page.reload();
  await expect(page.locator("#c-all")).toHaveText("2");
  await page.evaluate(() => document.fonts.ready);
  expect(messages).toEqual([]);
});
