// Craft / FM with "Acheté": an item bought to be forged has a purchase price instead of a recipe.
import { expect, openApp, openRecipeFolds, pickCatalogItem, test } from "./fixtures.js";

const CAPE = "Cape d'Ogivol";
const origin = (page, value) => page.locator(`#f-origin button[data-v="${value}"]`);

/** Adds the cape, bought for 2m and forged for 500k. */
async function addBoughtCape(page) {
  await origin(page, "bought").click();
  await pickCatalogItem(page, "cape d og", CAPE);
  await page.fill("#f-buy", "2m");
  await page.fill("#f-runes", "500k");
  await page.fill("#f-exp", "4m");
  await page.click("#f-submit");
  await expect(page.locator(".toast")).toContainText(`${CAPE} ajouté`);
}

test("a bought item shows no recipe; its investment is the purchase price plus FM", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#f-tax", "0");
  await pickCatalogItem(page, "cape d og", CAPE);
  await openRecipeFolds(page);
  await page.locator("#recipeBox input[data-ing]").first().fill("1000");
  await expect(page.locator("#f-cost")).not.toHaveValue("");

  // The computed cost of the craft does not become the purchase price.
  await origin(page, "bought").click();
  await expect(page.locator("#recipeBox input[data-ing]")).toHaveCount(0);
  await expect(page.locator("#f-cost")).toHaveValue("");

  await page.fill("#f-buy", "2m");
  await page.fill("#f-runes", "500k");
  await expect(page.locator("#f-cost")).toHaveValue(/^2\s500\s000$/);
  await page.fill("#f-exp", "4m");
  await expect(page.locator("#f-preview b")).toHaveText(/^1\s500\s000 /);

  // Typing the investment moves the purchase price; the FM cost stays.
  await page.fill("#f-cost", "3m");
  await expect(page.locator("#f-buy")).toHaveValue(/^2\s500\s000$/);
  await expect(page.locator("#f-runes")).toHaveValue(/^500\s000$/);

  // Back to crafted: the recipe and its computed cost return.
  await origin(page, "crafted").click();
  await expect(page.locator("#recipeBox input[data-ing]").first()).toHaveValue(/^1\s000$/);
  await expect(page.locator("#r-use")).toHaveCount(0);
  await origin(page, "bought").click();
  await expect(page.locator("#f-cost")).toHaveValue(/^3\s000\s000$/);
});

test("an investment typed first is the purchase price, and FM adds to it", async ({ page }) => {
  await openApp(page, { catalog: false });
  await origin(page, "bought").click();
  await page.fill("#f-item", "Objet hors catalogue");
  await page.fill("#f-cost", "1.8m");
  await page.fill("#f-runes", "300k");
  await expect(page.locator("#f-cost")).toHaveValue(/^2\s100\s000$/);
});

test("a bought item is recorded with its FM and no recipe, and remembered as bought", async ({ page }) => {
  await openApp(page);
  await addBoughtCape(page);
  await expect(page.locator(".open-row")).toContainText(/dont FM 500\s?k/);

  await page.locator(".open-row b").click();
  await expect(page.getByRole("dialog")).toContainText("Objet acheté");
  await expect(page.getByRole("dialog")).not.toContainText("Recette enregistrée");
  await page.click("#e-cancel");

  // Refaire, and picking the item again after another type, bring both amounts back.
  const expectFilled = async () => {
    await expect(origin(page, "bought")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#f-buy")).toHaveValue(/^2\s000\s000$/);
    await expect(page.locator("#f-runes")).toHaveValue(/^500\s000$/);
    await expect(page.locator("#f-cost")).toHaveValue(/^2\s500\s000$/);
  };
  await page.locator(".open-row").getByRole("button", { name: "Refaire" }).click();
  await expectFilled();
  await page.click("#f-reset");
  await origin(page, "crafted").click();
  await page.click('#f-cat button[data-v="resale"]');
  await expect(page.locator("#f-origin")).toBeHidden();
  await pickCatalogItem(page, "cape d og", CAPE);
  await expectFilled();
});

test("choosing Acheté first holds when picking an item crafted before", async ({ page }) => {
  await openApp(page);
  await pickCatalogItem(page, "cape d og", CAPE);
  await page.fill("#f-cost", "1m");
  await page.fill("#f-exp", "4m");
  await page.click("#f-submit");
  await expect(page.locator(".toast")).toContainText("ajouté");

  await origin(page, "bought").click();
  await pickCatalogItem(page, "cape d og", CAPE);
  await expect(origin(page, "bought")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#recipeBox input[data-ing]")).toHaveCount(0);
  // The craft's cost is not a purchase price; the planned sale still helps.
  await expect(page.locator("#f-cost")).toHaveValue("");
  await expect(page.locator("#f-exp")).toHaveValue(/^4\s000\s000$/);
});
