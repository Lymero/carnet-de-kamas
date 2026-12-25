// Investment from chat screenshots (ui/purchase-import.js), read by the real offline
// text reader on real screenshots (tests/e2e/screenshots/): the game's default dark chat,
// the same in light colours, and two overlapping halves of it.
import { readFileSync } from "node:fs";
import { formatKamas as formatted } from "../../src/js/domain/kamas.js";
import { expect, openApp, pickCatalogItem, test } from "./fixtures.js";

const shot = (name) => `tests/e2e/screenshots/${name}`;
const rows = (page) => page.locator("#r-rows tr[data-i]");
const kamas = (text) => Number(String(text).replace(/\D/g, ""));
/** The review list's total, as a number. */
const total = async (page) => kamas(await page.locator("#r-total").textContent());
/** A row's price, as a number. */
const price = async (row) => kamas(await row.locator('[data-f="price"]').inputValue());
const cost = async (page) => kamas(await page.locator("#f-cost").inputValue());

/** The prices in chat-purchases.png, read by eye. */
const TRUTH = [
  800, 951, 952, 952, 952, 952, 952, 9788, 21798, 21798, 21799, 21799, 21799, 21799, 21799, 21798, 21799, 21799, 228223,
  9889, 9889, 1587, 1587, 1588, 1588, 1588, 1589, 1589, 1589, 1589, 1589, 1590, 1899, 1899, 1900, 1900, 1900, 2036,
  2036, 2036, 2036, 29998,
];

// Reading takes a few seconds per screenshot, more on a slow machine.
test.describe.configure({ timeout: 90_000 });

/** Pastes a screenshot as Ctrl+V does after copying one. */
async function paste(page, name) {
  const bytes = readFileSync(shot(name)).toString("base64");
  await page.evaluate(
    ({ bytes, name }) => {
      const png = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([png], name, { type: "image/png" }));
      document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
    },
    { bytes, name },
  );
}

/** Waits until the screenshots are read and the investment filled. */
async function waitForReading(page, lots) {
  await expect(page.locator("#f-shots-check")).toHaveText(`Vérifier (${lots})`, { timeout: 60_000 });
}

test("a pasted screenshot fills the investment at once; the lines read can be checked and fixed", async ({ page }) => {
  await openApp(page, { catalog: false });
  await expect(page.locator("#f-shots-check")).toBeHidden();
  await paste(page, "chat-purchases.png");
  await expect(page.locator("#f-shots-status")).toHaveText("Lecture de la capture…");

  // The screenshot holds 42 purchases; the total goes straight into the field, no dialog.
  await waitForReading(page, 42);
  await expect(page.locator("#dlg")).not.toBeVisible();
  await expect(page.locator(".toast")).toContainText("(42 lots)");
  const filled = await cost(page);
  const truthTotal = TRUTH.reduce((a, b) => a + b, 0);
  expect(Math.abs(filled - truthTotal)).toBeLessThan(1000);

  // Checking: every line with its picture, in order; at most one price is wrong, and it is flagged.
  await page.click("#f-shots-check");
  await expect(page.locator("#dlg-title")).toHaveText("Achats lus");
  await expect(rows(page)).toHaveCount(42);
  await expect(rows(page).first().locator("canvas")).toHaveAttribute("aria-label", /1 x \[Serre d.Ikargn\]/);
  await expect(rows(page).last().locator("canvas")).toHaveAttribute("aria-label", /10 x \[Boucle des/);
  expect(await total(page)).toBe(filled);
  const pictureWidth = await rows(page)
    .first()
    .locator("canvas")
    .evaluate((c) => c.width);
  expect(pictureWidth).toBeGreaterThan(200);
  const wrong = [];
  for (const [i, expected] of TRUTH.entries()) {
    if ((await price(rows(page).nth(i))) !== expected) wrong.push(i);
  }
  expect(wrong.length).toBeLessThanOrEqual(1);
  for (const i of wrong) await expect(rows(page).nth(i)).toContainText("à vérifier");
  expect(await rows(page).filter({ hasText: "à vérifier" }).count()).toBeLessThan(6);
  expect(await rows(page).filter({ hasText: "manquante ?" }).count()).toBe(0);

  // Changes are dropped on "Annuler"…
  await rows(page).first().locator('[data-f="counted"]').uncheck();
  expect(await total(page)).toBe(filled - 800);
  await page.click("#dlg [data-close]");
  expect(await cost(page)).toBe(filled);
  await page.click("#f-shots-check");
  await expect(rows(page).first().locator('[data-f="counted"]')).toBeChecked();
  // A click outside the list closes it as "Annuler" does.
  await rows(page).first().locator('[data-f="counted"]').uncheck();
  await page.mouse.click(5, 5);
  await expect(page.locator("#dlg")).not.toBeVisible();
  expect(await cost(page)).toBe(filled);
  await page.click("#f-shots-check");
  await expect(rows(page).first().locator('[data-f="counted"]')).toBeChecked();

  // …and kept by "Utiliser ce total": fix a price, leave a line out, add one by hand.
  const row = rows(page).nth(1);
  const old = await price(row);
  await row.locator('[data-f="price"]').fill("1 000");
  await rows(page).first().locator('[data-f="counted"]').uncheck();
  await page.click("#r-add");
  await expect(page.locator("#r-use")).toBeDisabled(); // the new line has no price yet
  await expect(page.locator("#r-count")).toContainText("1 sans prix");
  await rows(page).last().locator('[data-f="item"]').fill("Plume de Tofu");
  await rows(page).last().locator('[data-f="price"]').fill("2 x 150"); // a calculation works here too
  const final = filled - old + 1000 - 800 + 300;
  expect(await total(page)).toBe(final);
  await expect(page.locator("#r-count")).toHaveText("42 lots");
  await page.click("#r-use");
  await expect(page.locator("#dlg")).not.toBeVisible();
  expect(await cost(page)).toBe(final);
  await expect(page.locator("#f-shots-check")).toHaveText("Vérifier (42)");

  // Typing another investment by hand forgets the screenshots.
  await page.fill("#f-cost", "1.2m");
  await expect(page.locator("#f-shots-check")).toBeHidden();
  await expect(page.locator("#f-shots-status")).toHaveText("");
});

test("reads a light chat theme as well, picked as a file", async ({ page }) => {
  await openApp(page, { catalog: false });
  await page.setInputFiles("#f-shots-file", shot("chat-light.png"));
  await waitForReading(page, 42);
  await page.click("#f-shots-check");
  expect(await price(rows(page).nth(18))).toBe(228223);
  expect(await rows(page).filter({ hasText: "à vérifier" }).count()).toBeLessThan(6);
});

test("a screenshot dropped on the form is read; other things dropped are left alone", async ({ page }) => {
  await openApp(page, { catalog: false });
  const bytes = readFileSync(shot("chat-cut-right.png")).toString("base64");
  const data = await page.evaluateHandle((bytes) => {
    const png = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([png], "chat.png", { type: "image/png" }));
    return data;
  }, bytes);
  const text = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "1 000");
    return data;
  });
  const form = page.locator("#addForm");

  await form.dispatchEvent("dragover", { dataTransfer: text });
  await expect(form).not.toHaveClass(/drop-over/);
  await form.dispatchEvent("dragover", { dataTransfer: data });
  await expect(form).toHaveClass(/drop-over/);
  await form.dispatchEvent("dragleave");
  await expect(form).not.toHaveClass(/drop-over/);

  await form.dispatchEvent("dragover", { dataTransfer: data });
  await form.dispatchEvent("drop", { dataTransfer: data });
  await expect(form).not.toHaveClass(/drop-over/);
  await waitForReading(page, 2);
  expect(await cost(page)).toBe(967 * 2);
});

test("a second screenshot adds to the first, without the lines both show", async ({ page }) => {
  await openApp(page, { catalog: false });
  await paste(page, "chat-top.png");
  await expect(page.locator("#f-shots-status")).toHaveText(/, 1 capture$/, { timeout: 60_000 });
  const first = await cost(page);
  await paste(page, "chat-bottom.png");
  await expect(page.locator("#f-shots-status")).toHaveText(/, 2 captures$/, { timeout: 60_000 });
  expect(await cost(page)).toBeGreaterThan(first);

  await page.click("#f-shots-check");
  await expect(page.locator("#r-rows tr.shot")).toHaveText(["Capture 1", "Capture 2"]);
  const repeats = rows(page).filter({ hasText: "doublon ?" });
  expect(await repeats.count()).toBeGreaterThanOrEqual(4);
  for (const box of await repeats.locator('[data-f="counted"]').all()) await expect(box).not.toBeChecked();
  expect(await total(page)).toBe(await cost(page));
  // Ticking one back adds it to the total.
  const before = await total(page);
  const value = await price(repeats.first());
  await repeats.first().locator('[data-f="counted"]').check();
  expect(await total(page)).toBe(before + value);
});

test("a huge screenshot is scaled down before it is read", async ({ page }) => {
  await openApp(page, { catalog: false });
  const bytes = readFileSync(shot("chat-cut-right.png")).toString("base64");
  await page.evaluate(async (bytes) => {
    const read = CanvasRenderingContext2D.prototype.getImageData;
    window.__pixels = [];
    CanvasRenderingContext2D.prototype.getImageData = function (x, y, width, height) {
      window.__pixels.push(width * height);
      return read.call(this, x, y, width, height);
    };
    // The same screenshot, blown up to 36 megapixels.
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))]));
    const scale = Math.sqrt(36_000_000 / (image.width * image.height));
    const canvas = document.createElement("canvas");
    canvas.width = image.width * scale;
    canvas.height = image.height * scale;
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const data = new DataTransfer();
    data.items.add(new File([blob], "huge.png", { type: "image/png" }));
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
  }, bytes);
  await waitForReading(page, 2);
  expect(await cost(page)).toBe(967 * 2);
  const pixels = await page.evaluate(() => window.__pixels);
  expect(pixels.length).toBeGreaterThan(0);
  expect(Math.max(...pixels)).toBeLessThanOrEqual(16_000_000);
});

test("refuses files that are not images; adding the trade forgets the screenshots", async ({ page }) => {
  await openApp(page, { catalog: false });
  await page.setInputFiles("#f-shots-file", [{ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") }]);
  await expect(page.locator(".toast")).toContainText("notes.txt n'est pas une image");
  await expect(page.locator("#f-shots-check")).toBeHidden();

  await paste(page, "chat-top.png");
  await expect(page.locator("#f-shots-check")).toBeVisible({ timeout: 60_000 });
  await page.fill("#f-item", "Cape d'Ogivol");
  await page.fill("#f-exp", "2m");
  await page.click("#f-submit");
  await expect(page.locator("#f-cost")).toHaveValue("");
  await expect(page.locator("#f-shots-check")).toBeHidden();
});

test("with a craft's recipe shown, the lots bought fill its unit prices", async ({ page }) => {
  await openApp(page);
  await pickCatalogItem(page, "Clef de l'Œil de Vortex", "Clef de l'Œil de Vortex");
  const top = async () => (await page.locator("#f-shots").boundingBox())?.y;
  const before = await top();
  await paste(page, "chat-purchases.png");
  await expect(page.locator(".toast")).toContainText("Recette : 5 prix remplis", { timeout: 60_000 });

  // Unit price = what was paid for the ingredient / how many were bought.
  const unit = (from, to, count) => Math.round(TRUTH.slice(from, to).reduce((a, b) => a + b, 0) / count);
  const field = (name) => page.getByLabel(`Prix unitaire ${name}`);
  await expect(field("Serre d'Ikargn")).toHaveValue(formatted(unit(0, 8, 17)));
  await expect(field("Œil de Harpille")).toHaveValue(formatted(unit(19, 21, 20)));
  await expect(field("Boucle des Égarés")).toHaveValue(formatted(unit(41, 42, 10)));
  await expect(field("Poisskaille")).toHaveValue("");
  // The cost follows the recipe.
  expect(await cost(page)).toBe(kamas(await page.locator("#r-tot").textContent()));
  await expect(page.locator("#f-shots-check")).toHaveText("Vérifier (42)");

  // Achat: no recipe, so the purchase price gets the total. The button has not moved.
  await page.click('#f-cat button[data-v="resale"]');
  await expect(page.locator(".toast")).toContainText("Prix d'achat : ");
  await expect(page.locator("#f-cost")).not.toHaveValue("");
  expect(await top()).toBe(before);
  const truthTotal = TRUTH.reduce((a, b) => a + b, 0);
  await expect.poll(async () => Math.abs((await cost(page)) - truthTotal)).toBeLessThan(1000);
});

/**
 * Chat screenshots cut in the ways players take them, and every lot in them read by eye:
 * [quantity, item, price of the lot]. "Kamatrix" lines cut on the right lose the end of
 * "kamas" but keep the whole price.
 */
const S = "Sourcil de Barbétoal";
const K = "Kamatrix";
const J = "Joyau de la couronne du roi Nidas";
const CROPS = {
  // No timestamp at all.
  "chat-no-time.png": [
    ...[2094, 2095, 2099, 2099, 2099, 2178, 2178].map((p) => [1, S, p]),
    [10, K, 9999],
    ...[966, 966, 967, 967, 967].map((p) => [1, K, p]),
    ...[5785, 5785, 5787, 5787].map((p) => [1, J, p]),
  ],
  // Whole "[13:54]" timestamps.
  "chat-time.png": [
    ...[1999, 2000, 2000, 2000, 2000, 2094, 2095, 2099, 2099, 2099, 2178, 2178].map((p) => [1, S, p]),
    [10, K, 9999],
    ...[966, 966, 967, 967, 967].map((p) => [1, K, p]),
    ...[5785, 5785, 5787, 5787].map((p) => [1, J, p]),
    [1, "Broderie de la Reine des Voleurs", 395000],
  ],
  // Cut on the right, in the middle of "kamas".
  "chat-cut-right.png": [
    [1, K, 967],
    [1, K, 967],
  ],
  // Timestamps cut on the left ("3:54]"), "kamas" cut on the right.
  "chat-cut-both.png": [...[967, 967, 967].map((p) => [1, K, p]), ...[5785, 5785, 5787, 5787].map((p) => [1, J, p])],
};

for (const [name, lots] of Object.entries(CROPS)) {
  test(`reads every lot of ${name}: quantity and price`, async ({ page }) => {
    await openApp(page, { catalog: false });
    await paste(page, name);
    await waitForReading(page, lots.length);
    await page.click("#f-shots-check");
    await expect(rows(page)).toHaveCount(lots.length);
    const read = [];
    for (const row of await rows(page).all()) {
      read.push([
        Number(await row.locator('[data-f="quantity"]').inputValue()),
        await row.locator("canvas").getAttribute("aria-label"),
        await price(row),
      ]);
    }
    expect(read.map(([quantity, , p]) => [quantity, p])).toEqual(lots.map(([quantity, , p]) => [quantity, p]));
    for (const [i, [, item]] of lots.entries()) expect(read[i][1]).toContain(`[${item}]`.slice(0, 9));
    expect(await total(page)).toBe(lots.reduce((sum, [, , p]) => sum + p, 0));
  });
}

test("lines starting with the timestamp's lone bracket keep their lot sizes", async ({ page }) => {
  // Cut just after the timestamps: each line starts with "] ", which once read as "11 x".
  await openApp(page, { catalog: false });
  await paste(page, "chat-cut-time.png");
  await expect(page.locator("#f-shots-check")).toBeVisible({ timeout: 60_000 });
  await page.click("#f-shots-check");
  /** @type {Record<string, number>} */
  const units = {};
  for (const row of await rows(page).all()) {
    const label = (await row.locator("canvas").getAttribute("aria-label")) ?? "";
    const item = /\[([^\]]+)\]/.exec(label)?.[1] ?? label;
    units[item] = (units[item] ?? 0) + Number(await row.locator('[data-f="quantity"]').inputValue());
  }
  expect(units).toMatchObject({
    Kamatrix: 15,
    "Joyau de la couronne du roi Nidas": 4,
    "Broderie de la Reine des Voleurs": 4,
    "Trame Dimensionnelle": 20,
  });
  expect(Object.entries(units).find(([item]) => item.startsWith("Fragment"))?.[1]).toBe(15);
});
