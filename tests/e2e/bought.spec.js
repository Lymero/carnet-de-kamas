// Type "Achat": a bought item has a purchase price instead of a recipe, and may be forged (FM).
import { addTrade, expect, openApp, openRecipeFolds, pickCatalogItem, test } from "./fixtures.js";

const CAPE = "Cape d'Ogivol";
const type = (page, value) => page.locator(`#f-cat button[data-v="${value}"]`);

/** Adds the cape, bought for 2m and forged for 500k. */
async function addBoughtCape(page, { sold = false } = {}) {
  await type(page, "resale").click();
  await page.selectOption("#f-tax", "0");
  await pickCatalogItem(page, "cape d og", CAPE);
  await page.fill("#f-cost", "2m");
  await page.fill("#f-runes", "500k");
  await page.fill("#f-exp", "4m");
  if (sold) await page.check("#f-sold");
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
  await type(page, "resale").click();
  await expect(page.locator("#recipeBox input[data-ing]")).toHaveCount(0);
  await expect(page.locator("#f-cost")).toHaveValue("");

  // One field for what it cost; the investment is that plus FM.
  await expect(page.locator("label[for=f-cost]")).toHaveText("Prix d'achat");
  await page.fill("#f-cost", "2m");
  await expect(page.locator("#f-investment")).toContainText(/Investissement\s*2\s000\s000/);
  await page.fill("#f-runes", "500k");
  await expect(page.locator("#f-investment")).toContainText(/Investissement\s*2\s500\s000/);
  await page.fill("#f-exp", "4m");
  await expect(page.locator("#f-preview b")).toHaveText(/^1\s500\s000 /);

  // Back to a craft: the recipe and its computed cost return.
  await type(page, "craft").click();
  await expect(page.locator("#recipeBox input[data-ing]").first()).toHaveValue(/^1\s000$/);
  await expect(page.locator("#r-use")).toBeHidden();
  await type(page, "resale").click();
  await expect(page.locator("#f-cost")).toHaveValue(/^2\s000\s000$/);
});

test("a cost typed as a craft becomes the purchase price, and FM stays", async ({ page }) => {
  await openApp(page, { catalog: false });
  await page.fill("#f-item", "Objet hors catalogue");
  await page.fill("#f-cost", "1.8m");
  await page.fill("#f-runes", "300k");
  await type(page, "resale").click();
  await expect(page.locator("#f-cost")).toHaveValue(/^1\s800\s000$/);
  await expect(page.locator("#f-investment")).toContainText(/2\s100\s000/);
});

test("a purchase price is required, even with an FM cost", async ({ page }) => {
  await openApp(page, { catalog: false });
  await type(page, "resale").click();
  await page.fill("#f-item", "Kokulte");
  await page.keyboard.press("Escape");
  await page.fill("#f-runes", "300k");
  await page.fill("#f-exp", "1m");
  await page.click("#f-submit");
  await expect(page.locator(".toast")).toContainText("Prix d'achat : montant illisible");
  await expect(page.locator("#f-cost")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#f-cost")).toBeFocused();
  await expect(page.locator("#c-all")).toHaveText("0");

  // Something found or given cost nothing.
  await page.fill("#f-cost", "0");
  await page.click("#f-submit");
  await expect(page.locator(".toast")).toContainText("Kokulte ajouté");
});

test("a bought item is recorded with its FM and no recipe, and filled again the same way", async ({ page }) => {
  await openApp(page);
  await addBoughtCape(page);
  await expect(page.locator(".open-row")).toContainText(/dont FM 500\s?k/);

  await page.locator(".open-row b").click();
  await expect(page.getByRole("dialog")).toContainText(/dont FM 500\s?k/);
  await expect(page.getByRole("dialog")).not.toContainText("Recette enregistrée");
  await page.click("#e-cancel");

  // Refaire, and picking the item again, bring both amounts back.
  const expectFilled = async () => {
    await expect(type(page, "resale")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#f-cost")).toHaveValue(/^2\s000\s000$/);
    await expect(page.locator("#f-runes")).toHaveValue(/^500\s000$/);
    await expect(page.locator("#f-investment")).toContainText(/2\s500\s000/);
  };
  await page.locator(".open-row").getByRole("button", { name: "Refaire" }).click();
  await expectFilled();
  await page.click("#f-reset");
  await pickCatalogItem(page, "cape d og", CAPE);
  await expectFilled();
});

test("the FM of bought items counts in Analyse", async ({ page }) => {
  await openApp(page);
  await addBoughtCape(page, { sold: true });
  await page.click('#tabs a[data-v="analyse"]');
  const panel = page.locator("#view .split .panel").nth(1);
  await expect(panel.locator("h3")).toHaveText("Achat");
  await expect(panel).toContainText(/dont FM 500\s?k · 20\s%/);
});

test("choosing Achat first holds when picking an item crafted before", async ({ page }) => {
  await openApp(page);
  await pickCatalogItem(page, "cape d og", CAPE);
  await page.fill("#f-cost", "1m");
  await page.fill("#f-exp", "4m");
  await page.click("#f-submit");
  await expect(page.locator(".toast")).toContainText("ajouté");

  await type(page, "resale").click();
  await pickCatalogItem(page, "cape d og", CAPE);
  await expect(type(page, "resale")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#recipeBox input[data-ing]")).toHaveCount(0);
  // The craft's cost is not a purchase price; the planned sale still helps.
  await expect(page.locator("#f-cost")).toHaveValue("");
  await expect(page.locator("#f-exp")).toHaveValue(/^4\s000\s000$/);
});

test("a trade recorded as a craft can be changed to Achat, which hides its recipe", async ({ page }) => {
  await openApp(page);
  await pickCatalogItem(page, "cape d og", CAPE);
  await page.fill("#f-runes", "500k");
  await page.fill("#f-cost", "2m");
  await page.fill("#f-exp", "4m");
  await page.click("#f-submit");
  await expect(page.locator(".toast")).toContainText("ajouté");

  await page.locator(".open-row b").click();
  await expect(page.getByRole("dialog")).toContainText("Recette enregistrée");
  await page.selectOption("#e-cat", "resale");
  await page.click("#e-save");
  await expect(page.locator(".open-row .pill").first()).toHaveText("Achat");
  await page.locator(".open-row b").click();
  await expect(page.getByRole("dialog")).not.toContainText("Recette enregistrée");
  await page.click("#e-cancel");
  await page.locator(".open-row").getByRole("button", { name: "Refaire" }).click();
  await expect(page.locator("#f-cost")).toHaveValue(/^2\s000\s000$/);
});

test("a plain resale needs only its purchase price", async ({ page }) => {
  await openApp(page, { catalog: false });
  await addTrade(page, { item: "Kokulte", cat: "resale", cost: "500k", expected: "700k" });
  await expect(page.locator(".open-row")).toContainText("Achat");
  await expect(page.locator(".open-row")).not.toContainText("dont FM");
});
