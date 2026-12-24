// The "En cours" view: recording a sale.
import { addTrade, expect, openApp, test } from "./fixtures.js";

test.beforeEach(async ({ page }) => {
  await openApp(page, { catalog: false });
  await addTrade(page, { item: "Kokulte", cat: "resale", cost: "1m", expected: "1.5m", date: "2026-01-10" });
});

test("a sale is recorded with the real price and date", async ({ page }) => {
  const row = page.locator(".open-row", { hasText: "Kokulte" });
  await row.getByRole("button", { name: "Vendu" }).click();
  await expect(page.locator("#s-price")).toBeFocused();
  await page.fill("#s-price", "2m");
  await page.fill("#s-date", "2026-01-20");
  await page.press("#s-price", "Enter");
  await expect(page.locator(".toast")).toContainText("Kokulte vendu : +100 %");
  await expect(page.locator(".open-row")).toHaveCount(0);
  await expect(page.locator("#c-open")).toHaveText("0");
});

test("a sale dated before the trade is refused", async ({ page }) => {
  await page.locator(".open-row").getByRole("button", { name: "Vendu" }).click();
  await page.fill("#s-date", "2026-01-01");
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(page.locator(".toast")).toContainText("avant la date de l'opération");
  await expect(page.locator(".open-row")).toHaveCount(1);
});

test("the sale price being typed survives a live update of the list", async ({ page }) => {
  await page.locator(".open-row").getByRole("button", { name: "Vendu" }).click();
  await page.fill("#s-price", "3m");
  // Adding another trade re-renders the whole list.
  await addTrade(page, { item: "Gelano", cat: "resale", cost: "100k", expected: "150k", date: "2026-01-11" });
  await expect(page.locator(".open-row")).toHaveCount(2);
  await expect(page.locator("#s-price")).toHaveValue("3m");
});

test("cancelling the sale form keeps the trade for sale", async ({ page }) => {
  await page.locator(".open-row").getByRole("button", { name: "Vendu" }).click();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".sell")).toHaveCount(0);
  await expect(page.locator(".open-row").getByRole("button", { name: "Vendu" })).toBeFocused();
});

test("clicking a row opens the editor, but Vendu and the sale form don't", async ({ page }) => {
  const row = page.locator(".open-row", { hasText: "Kokulte" });
  await expect(row.getByRole("button", { name: "Modifier" })).toHaveCount(0);
  await row.getByRole("button", { name: "Vendu" }).click();
  await page.click("#s-date");
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Annuler" }).click();

  await row.locator(".it b").click();
  await expect(page.getByRole("dialog", { name: "Kokulte" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  await row.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Kokulte" })).toBeVisible();
});

test("a trade added today comes first, above older trades of the same date", async ({ page }) => {
  await addTrade(page, { item: "Gelano", cat: "resale", cost: "100k", expected: "150k", date: "2026-01-10" });
  await addTrade(page, { item: "Amulette", cat: "resale", cost: "100k", expected: "150k", date: "2026-01-10" });
  const names = page.locator(".open-row .it b");
  await expect(names).toHaveText(["Amulette", "Gelano", "Kokulte"]);
  await page.click('#tabs a[data-v="historique"]');
  await expect(page.locator("#h-results tbody td.obj")).toHaveText(["Amulette", "Gelano", "Kokulte"]);
});

test("the list is sorted like the history", async ({ page }) => {
  await addTrade(page, { item: "Gelano", cat: "craft", cost: "3m", expected: "3.3m", date: "2026-01-12" });
  await addTrade(page, { item: "Amulette", cat: "resale", cost: "100k", expected: "300k", date: "2026-01-11" });
  const names = page.locator(".open-row .it b");
  await expect(names).toHaveText(["Gelano", "Amulette", "Kokulte"]); // newest first
  await page.locator(".open-sort").getByRole("button", { name: "Investi" }).click();
  await expect(names).toHaveText(["Gelano", "Kokulte", "Amulette"]);
  await page
    .locator(".open-sort")
    .getByRole("button", { name: /Investi/ })
    .click();
  await expect(names).toHaveText(["Amulette", "Kokulte", "Gelano"]);
  await page.locator(".open-sort").getByRole("button", { name: "Marge" }).click();
  await expect(names).toHaveText(["Amulette", "Kokulte", "Gelano"]);
  await page.locator(".open-sort").getByRole("button", { name: "Objet" }).click();
  await expect(names).toHaveText(["Amulette", "Gelano", "Kokulte"]);
});

test("the date, the type and the days for sale stay on one line", async ({ page }) => {
  await addTrade(page, { item: "Gelano", cat: "craft", cost: "1m", expected: "1.2m", date: "2026-01-12" });
  for (const row of await page.locator(".open-row .it small").all()) {
    const height = await row.evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBeLessThan(26);
    await expect(row).toContainText("j en vente");
  }
});

test("part of a lot is sold, and the rest stays for sale at its share of the cost", async ({ page }) => {
  // Make the trade a lot of 10 through the editor.
  await page.locator(".open-row .it b").click();
  await page.fill("#e-qty", "10");
  await page.click("#e-save");
  const row = page.locator(".open-row", { hasText: "Kokulte" });
  await expect(row.locator(".lot")).toHaveText("×10");

  await row.getByRole("button", { name: "Vendu" }).click();
  await expect(page.locator("#s-price")).toHaveValue(/^1\s500\s000$/);
  await page.fill("#s-qty", "4");
  await expect(page.locator("#s-price")).toHaveValue(/^600\s000$/);
  await page.fill("#s-price", "800k");
  await page.fill("#s-date", "2026-01-20");
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(page.locator(".toast")).toContainText("Kokulte vendu (4 sur 10) : +100 %");

  await expect(page.locator(".open-row")).toHaveCount(1);
  await expect(row.locator(".lot")).toHaveText("×6");
  await expect(page.locator(".sell")).toHaveCount(0);
  await expect(row.locator(".c").first()).toContainText(/600\sk/);
  await page.goto(page.url().replace(/#.*$/, "") + "#historique");
  await expect(page.locator("td.obj", { hasText: "Kokulte" }).locator(".lot")).toHaveCount(2);
});

test("the profit shows before confirming, and follows the price, the tax and the quantity", async ({ page }) => {
  await page.locator(".open-row .it b").click();
  await page.fill("#e-qty", "10");
  await page.click("#e-save");
  await page.locator(".open-row").getByRole("button", { name: "Vendu" }).click();
  const shown = page.locator("#s-profit");
  await expect(shown).toHaveText(/^500\s000 \(\+50\s%\)$/);
  await page.fill("#s-price", "800k");
  await expect(shown).toHaveText(/^-200\s000 \(-20\s%\)$/);
  await expect(shown).toHaveClass(/neg/);
  await page.selectOption("#s-tax", "2");
  await expect(shown).toHaveText(/^-216\s000 /);
  // 4 of the 10 items cost 400k.
  await page.fill("#s-qty", "4");
  await expect(shown).toHaveText(/^384\s000 \(\+96\s%\)$/);
  await page.fill("#s-price", "beaucoup");
  await expect(shown).toHaveText("—");
});

test("a sale can be undone from the message", async ({ page }) => {
  await page.locator(".open-row").getByRole("button", { name: "Vendu" }).click();
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(page.locator("#c-open")).toHaveText("0");
  const toast = page.locator(".toast");
  await toast.getByRole("button", { name: "Annuler" }).click();
  await expect(toast).toContainText("Kokulte remis en vente");
  await expect(page.locator(".open-row")).toHaveCount(1);
  await expect(page.locator("#c-all")).toHaveText("1");
});

test("the amounts line up under their header, which sorts by profit too", async ({ page }) => {
  await addTrade(page, { item: "Gelano", cat: "resale", cost: "100m", expected: "101m", date: "2026-01-09" });
  const header = page.locator(".open-sort").getByRole("button", { name: "Bénéfice" });
  await header.click();
  await expect(page.locator(".open-row .it b")).toHaveText(["Gelano", "Kokulte"]);
  const right = (/** @type {import("@playwright/test").Locator} */ l) =>
    l.evaluate((el) => Math.round(el.getBoundingClientRect().right));
  for (const row of await page.locator(".open-row").all()) {
    expect(Math.abs((await right(row.locator(".c").nth(2))) - (await right(header)))).toBeLessThanOrEqual(1);
  }
  await expect(page.locator(".open-row").first().locator(".c").nth(2)).toContainText(/1\sM/);
});

test("a refused sale date is marked and focused until corrected", async ({ page }) => {
  await page.locator(".open-row").getByRole("button", { name: "Vendu" }).click();
  await page.fill("#s-date", "2026-01-01");
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(page.locator("#s-date")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#s-date")).toBeFocused();
  await page.fill("#s-date", "2026-01-20");
  await expect(page.locator("#s-date")).not.toHaveAttribute("aria-invalid", "true");
});

test("fields side by side have the same height, whatever their type", async ({ page }) => {
  /** The heights of the text, date and list fields visible in `form`. */
  const heights = (/** @type {string} */ form) =>
    page
      .locator(form)
      .locator('input[type="text"]:visible, input[type="date"]:visible, select:visible')
      .evaluateAll((fields) => [...new Set(fields.map((field) => field.getBoundingClientRect().height))]);
  const row = page.locator(".open-row", { hasText: "Kokulte" });
  expect(await heights("#addForm")).toEqual([40]);

  await row.getByRole("button", { name: "Vendu" }).click();
  expect(await heights(".sell")).toEqual([40]);

  await row.getByRole("button", { name: "Annuler" }).click();
  await row.locator(".it b").click();
  await expect(page.locator("dialog[open]")).toBeVisible();
  expect(await heights("dialog[open]")).toEqual([40]);
});
