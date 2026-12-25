// Installs the previous release on Windows, updates it with a new installer the way the
// app's updater does, and checks that the new version opens with the data intact. Then
// uninstalls it and installs the new version from scratch.
//
//   node tests/desktop/install-update.js <setup.exe> [<setup.exe.sig>]
//
// With the signature file, it also checks that installed apps would accept the update.
//
// It uses the real install and data folders, as an update does, so it only runs on CI's
// throwaway machines. It needs no DevTools (see app.spec.js): the app copies its data file
// to a backup only once its page has started and read that file, so the backups prove it.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { isSignedFor } from "../../scripts/updater-signature.js";

const run = promisify(execFile);
const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));

const REPOSITORY = "Lymero/carnet-de-kamas";
const EXE_NAME = "carnet-de-kamas.exe";
/** What the updater passes to the installer (tauri-plugin-updater, install mode "passive"). */
const UPDATER_ARGS = ["/P", "/R", "/UPDATE", "/ARGS"];
const INSTALL_TIMEOUT_MS = 180_000;
/** A first start on a fresh machine (WebView2 setting up its profile) can take a while. */
const START_TIMEOUT_MS = 90_000;

const DATA = JSON.stringify(
  {
    version: 1,
    trades: {
      s001: { date: "2026-01-10", item: "Kokulte", cat: "resale", cost: 1000, expected: 2000, sold: false },
      s002: {
        date: "2026-01-11",
        item: "Cape d'Ogivol",
        cat: "craft",
        cost: 831000,
        runes: 830000,
        expected: 2000000,
        sold: true,
        soldPrice: 1900000,
        soldDate: "2026-01-12",
        hdvTax: 2,
      },
    },
    prices: { 13157: 12500 },
  },
  null,
  2,
);

const [installerArg, signatureArg] = process.argv.slice(2);
// Only for listing the releases: taken out of the environment, which the installers and the app inherit.
const token = process.env.GH_TOKEN;
delete process.env.GH_TOKEN;
if (process.platform !== "win32" || !process.env.CI) {
  throw new Error("This replaces the installed app and its data: it only runs on CI's Windows machines.");
}
if (!installerArg) throw new Error("usage: node tests/desktop/install-update.js <setup.exe> [<setup.exe.sig>]");

const installer = resolve(installerArg);
const { version } = await readJson("../../package.json");
const installFolder = join(process.env.LOCALAPPDATA, "Carnet de Kamas");
const exe = join(installFolder, EXE_NAME);
const dataFolder = join(process.env.APPDATA, "Carnet de Kamas");
const dataFile = join(dataFolder, "carnet.json");
const backupFile = join(dataFolder, "carnet.backup.json");
const versionBackup = (/** @type {string} */ v) => join(dataFolder, `carnet.before-${v}.backup.json`);

const exists = (/** @type {string} */ path) =>
  access(path).then(
    () => true,
    () => false,
  );

async function waitFor(what, check, timeout) {
  const end = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(500);
  }
}

async function isRunning() {
  const { stdout } = await run("tasklist", ["/FI", `IMAGENAME eq ${EXE_NAME}`, "/FO", "CSV", "/NH"]);
  return stdout.includes(EXE_NAME);
}

async function closeApp() {
  await run("taskkill", ["/F", "/T", "/IM", EXE_NAME]);
  await waitFor("the app to close", async () => !(await isRunning()), 30_000);
}

function startApp() {
  spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
}

async function installedVersion() {
  const script = "(Get-Item -LiteralPath $env:APP_EXE).VersionInfo.ProductVersion";
  const { stdout } = await run("powershell", ["-NoProfile", "-Command", script], {
    env: { ...process.env, APP_EXE: exe },
  });
  return stdout.trim();
}

/** Waits until the app has read its data and backed it up to `backup`, then checks nothing was altered. */
async function checkOpened(backup) {
  await waitFor(`the app to open and write ${backup}`, () => exists(backup), START_TIMEOUT_MS);
  await sleep(3000); // long enough for a crash just after the start, or an unwanted write, to show
  assert.equal(await isRunning(), true, "the app is still running");
  assert.equal(await readFile(backup, "utf8"), DATA, "the backup is the data file as it was");
  assert.equal(await readFile(dataFile, "utf8"), DATA, "the data file is untouched");
}

/** Downloads the setup.exe of the latest published release of another version. */
async function downloadPrevious(folder) {
  const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases?per_page=20`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error(`Listing the releases failed: ${response.status}`);
  const release = (await response.json()).find((r) => !r.draft && !r.prerelease && r.tag_name !== `v${version}`);
  const asset = release?.assets.find(({ name }) => name.endsWith("-setup.exe"));
  if (!asset) throw new Error("No earlier release with a Windows installer");
  const download = await fetch(asset.browser_download_url);
  if (!download.ok) throw new Error(`Downloading ${asset.name} failed: ${download.status}`);
  const path = join(folder, asset.name);
  await writeFile(path, Buffer.from(await download.arrayBuffer()));
  return { path, version: release.tag_name.slice(1) };
}

if (signatureArg) {
  const { plugins } = await readJson("../../src-tauri/tauri.conf.json");
  const signature = await readFile(signatureArg, "utf8");
  const accepted = isSignedFor(await readFile(installer), signature, plugins.updater.pubkey, version);
  assert.ok(accepted, "the update's signature");
  console.log("✓ installed apps accept the update's signature");
}

const temp = await mkdtemp(join(tmpdir(), "carnet-update-"));
try {
  const previous = await downloadPrevious(temp);
  await run(previous.path, ["/S"], { timeout: INSTALL_TIMEOUT_MS });
  assert.equal(await installedVersion(), previous.version);
  await mkdir(dataFolder, { recursive: true });
  await writeFile(dataFile, DATA);
  startApp();
  await checkOpened(versionBackup(previous.version));
  console.log(`✓ ${previous.version} installed and opened on a data file`);

  // The app exits as soon as it has started the installer, which reopens it when done.
  await closeApp();
  await run(installer, UPDATER_ARGS, { timeout: INSTALL_TIMEOUT_MS });
  assert.equal(await installedVersion(), version);
  await waitFor("the installer to reopen the app", isRunning, 30_000);
  await checkOpened(versionBackup(version));
  console.log(`✓ updated to ${version}, which reopened with the data intact`);

  await closeApp();
  await run(join(installFolder, "uninstall.exe"), ["/S"], { timeout: INSTALL_TIMEOUT_MS });
  // The uninstaller goes on from a copy of itself after this call returns.
  await waitFor("the app to be uninstalled", async () => !(await exists(installFolder)), 60_000);
  assert.equal(await readFile(dataFile, "utf8"), DATA, "uninstalling keeps the data file");
  console.log("✓ uninstalled, keeping the data file");

  await rm(backupFile);
  await run(installer, ["/S"], { timeout: INSTALL_TIMEOUT_MS });
  assert.equal(await installedVersion(), version);
  startApp();
  await checkOpened(backupFile);
  console.log(`✓ ${version} installed from scratch and opened`);
} finally {
  if (await isRunning()) await closeApp();
  await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
