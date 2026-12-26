// The FM sessions of an item for sale, added from its row in En cours.
import { addTrade, expect, openApp, test } from "./fixtures.js";

test.beforeEach(async ({ page }) => {
  await openApp(page, { catalog: false });
  await page.fill("#f-runes", "350k");
  await addTrade(page, { item: "Kokulte", cat: "resale", cost: "8m", expected: "14m", date: "2026-01-10" });
});

const rowOf = (/** @type {import("@playwright/test").Page} */ page) =>
  page.locator(".open-row", { hasText: "Kokulte" });
const fmButton = (/** @type {import("@playwright/test").Page} */ page) =>
  rowOf(page).getByRole("button", { name: "FM", exact: true });

test("a session worked out from before and after adds to the item's FM, investment and profit", async ({ page }) => {
  await fmButton(page).click();
  await expect(page.locator("#m-cost")).toBeFocused();
  const sessions = page.locator(".forge li");
  await expect(sessions).toHaveText([/10\/01\/26\s*350\s000/]);
  await expect(page.locator("#m-totals")).toHaveText(/FM 350\s000.*5\s650\s000/);

  await page.fill("#m-date", "2026-01-12");
  await page.fill("#m-kb", "12m");
  await page.fill("#m-rb", "900k");
  await page.fill("#m-ka", "11.7m");
  await page.fill("#m-ra", "720k");
  await expect(page.locator("#m-cost")).toHaveValue(/^480\s000$/);
  await expect(page.locator("#m-cost")).toHaveJSProperty("readOnly", true);
  await expect(page.locator("#m-totals")).toHaveText(/FM 830\s000.*5\s170\s000/);
  await page.press("#m-ra", "Enter");

  await expect(page.locator(".toast")).toContainText(/Kokulte : session ajoutée, FM 830\s000/);
  await expect(page.locator(".forge")).toHaveCount(0);
  await expect(fmButton(page)).toBeFocused();
  await expect(rowOf(page).locator(".fm")).toHaveText(/830\sk/);
  await expect(rowOf(page).locator(".c").nth(2)).toContainText(/5,17\sM/);

  // The next one starts empty; the edit dialog tells the sessions apart.
  await fmButton(page).click();
  await expect(sessions).toHaveCount(2);
  await expect(page.locator("#m-kb")).toHaveValue("");
  await page.getByRole("button", { name: "Fermer" }).click();
  await rowOf(page).locator(".it b").click();
  await expect(page.locator("#e-cost")).toHaveValue(/^8\s830\s000$/);
  await expect(page.getByRole("dialog")).toContainText(/350\sk le 10\/01\/26, 480\sk le 12\/01\/26/);
});

test("a session is removed in one click, and put back from the message", async ({ page }) => {
  await fmButton(page).click();
  await page.getByRole("button", { name: "Supprimer la session du 10/01/26" }).click();
  await expect(page.locator(".forge")).toContainText("Aucune pour l'instant");
  await expect(rowOf(page).locator(".fm")).toHaveCount(0);
  await expect(rowOf(page).locator(".c").first()).toContainText(/8\sM/);
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".forge li")).toHaveCount(1);
  await expect(rowOf(page).locator(".fm")).toHaveText(/350\sk/);
});

test("of two sessions on one date, the one clicked is removed", async ({ page }) => {
  await fmButton(page).click();
  await page.fill("#m-date", "2026-01-10");
  await page.fill("#m-cost", "480k");
  await page.press("#m-cost", "Enter");
  await fmButton(page).click();
  const sessions = page.locator(".forge li");
  await expect(sessions).toHaveText([/350\s000/, /480\s000/]);
  await sessions.nth(1).getByRole("button").click();
  await expect(sessions).toHaveText([/350\s000/]);
  await expect(rowOf(page).locator(".fm")).toHaveText(/350\sk/);
});

test("a session with no cost, or more after than before, is refused", async ({ page }) => {
  await fmButton(page).click();
  await page.getByRole("button", { name: "Ajouter la session" }).click();
  await expect(page.locator("#m-cost")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#m-warn")).toBeHidden();
  await page.fill("#m-kb", "1m");
  await page.fill("#m-ka", "2m");
  await expect(page.locator("#m-warn")).toBeVisible();
  await page.getByRole("button", { name: "Ajouter la session" }).click();
  await expect(page.locator(".toast")).toContainText("Coût de la session illisible");
  await page.fill("#m-ka", "800k");
  await expect(page.locator("#m-warn")).toBeHidden();
  await expect(page.locator("#m-cost")).toHaveValue(/^200\s000$/);
  await expect(page.locator("#m-cost")).not.toHaveAttribute("aria-invalid", "true");
  // Emptying the balance brings the typed cost back.
  await page.fill("#m-ka", "");
  await expect(page.locator("#m-cost")).toHaveValue("");
  await expect(page.locator("#m-cost")).toHaveJSProperty("readOnly", false);
});

test("the session being typed survives a live update; the sale form takes its place", async ({ page }) => {
  await fmButton(page).click();
  await page.fill("#m-kb", "3m");
  await page.locator(".forge summary").click();
  await addTrade(page, { item: "Gelano", cat: "resale", cost: "100k", expected: "150k", date: "2026-01-11" });
  await expect(page.locator(".open-row")).toHaveCount(2);
  await expect(page.locator("#m-kb")).toBeHidden(); // the calculator stays folded
  await expect(page.locator("#m-kb")).toHaveValue("3m");
  await rowOf(page).getByRole("button", { name: "Vendu" }).click();
  await expect(page.locator(".forge")).toHaveCount(0);
  await expect(page.locator(".sell")).toHaveCount(1);
  await fmButton(page).click();
  await expect(page.locator(".sell")).toHaveCount(0);
  // Clicks in the panel never open the editor.
  await page.locator(".forge h3").first().click();
  await expect(page.getByRole("dialog")).toBeHidden();
});

/** Adds a session with a typed cost to the item, from its row. */
async function addSession(page, date, cost) {
  await fmButton(page).click();
  await page.fill("#m-date", date);
  await page.fill("#m-cost", cost);
  await page.press("#m-cost", "Enter");
  await expect(page.locator(".forge")).toHaveCount(0);
}

test("putting back a session restores an investment edited to less than the FM", async ({ page }) => {
  await rowOf(page).locator(".it b").click();
  await page.fill("#e-cost", "100k");
  await page.click("#e-save");
  await fmButton(page).click();
  await page.locator(".forge li button").click();
  await expect(page.locator(".forge li")).toHaveCount(0);
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".forge li")).toHaveCount(1);
  await rowOf(page).locator(".it b").click();
  await expect(page.locator("#e-cost")).toHaveValue(/^100\s000$/);
});

test("selling part of a lot shares its sessions; undoing the sale puts them back", async ({ page }) => {
  await addSession(page, "2026-01-12", "480k");
  await rowOf(page).locator(".it b").click();
  await page.fill("#e-qty", "10");
  await page.click("#e-save");

  const sell = async () => {
    await rowOf(page).getByRole("button", { name: "Vendu" }).click();
    await page.fill("#s-qty", "4");
    await page.getByRole("button", { name: "Confirmer" }).click();
    await expect(page.locator(".toast")).toContainText("Kokulte vendu (4 sur 10)");
  };
  await sell();
  await fmButton(page).click();
  await expect(page.locator(".forge li")).toHaveText([/10\/01\/26\s*210\s000/, /12\/01\/26\s*288\s000/]);
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".toast")).toContainText("Kokulte remis en vente");
  await expect(page.locator(".forge li")).toHaveText([/350\s000/, /480\s000/]);
  await page.getByRole("button", { name: "Fermer" }).click();

  // The sold part keeps its share too, shown in the edit dialog from Historique.
  await sell();
  await page.click('#tabs a[data-v="historique"]');
  await page.locator("#h-results tbody tr", { hasText: "4×" }).click();
  await expect(page.getByRole("dialog")).toContainText(/332\sk \(140\sk le 10\/01\/26, 192\sk le 12\/01\/26\)/);
});

for (const width of [380, 500, 800, 1100, 1280]) {
  test(`the row and its sessions fit a ${width} px window`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await fmButton(page).click();
    const overflow = await page.evaluate(() => {
      const right = document.querySelector(".open-row").getBoundingClientRect().right;
      const inside = [...document.querySelectorAll(".open-row *")].filter((el) => !el.closest("svg, select"));
      return {
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        row: Math.max(...inside.map((el) => el.getBoundingClientRect().right)) - right,
      };
    });
    expect(overflow.page).toBeLessThanOrEqual(0);
    expect(overflow.row).toBeLessThanOrEqual(0);
    // The date, the cost and its calculator button are above the calculator, never over it.
    const box = async (/** @type {string} */ selector) => await page.locator(selector).boundingBox();
    const calculator = (await box(".forge .bal")).y;
    const cost = await box("#m-cost");
    const button = await box(".forge summary");
    const date = await box("#m-date");
    for (const field of [date, cost, button]) expect(field.y + field.height).toBeLessThanOrEqual(calculator);
    expect(Math.abs(button.y - cost.y)).toBeLessThanOrEqual(1);
    expect(date.x + date.width <= cost.x || date.y + date.height <= cost.y).toBe(true);
  });
}
