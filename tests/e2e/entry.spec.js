// The entry form: autocomplete, recipe helper, preview, adding trades.
import { addTrade, expect, openApp, openRecipeFolds, pickCatalogItem, test } from "./fixtures.js";

test("served without the data API, the status says nothing is saved", async ({ page }) => {
  await openApp(page, { catalog: false });
  await expect(page.locator("#status")).toContainText("Sauvegarde indisponible");
  await expect(page.locator("#status")).toHaveClass(/warn/);
});

test("autocomplete suggests catalog items and the recipe helper prices the craft", async ({ page }) => {
  await openApp(page);
  // Apostrophes and case don't matter in the search.
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await expect(page.locator("#f-item")).toHaveAttribute("aria-expanded", "false");
  const recipe = page.locator("#recipeBox");
  await expect(recipe).toBeVisible();
  // The details start folded.
  await expect(recipe.locator("details.fold[open]")).toHaveCount(0);
  await openRecipeFolds(page);

  // A unit price fills the cost while it follows the recipe.
  await recipe.locator("input[data-ing]").first().fill("1000");
  await expect(page.locator("#f-cost")).not.toHaveValue("");
  await expect(recipe.getByRole("button", { name: "Utiliser le coût calculé" })).toBeHidden();

  // Typing the cost by hand stops following; the button turns it back on.
  await page.fill("#f-cost", "5m");
  await recipe.getByRole("button", { name: "Utiliser le coût calculé" }).click();
  await expect(page.locator("#f-cost")).not.toHaveValue("5m");
});

test("the number of crafts multiplies the recipe, its cost and the planned sale", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#f-tax", "0");
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await openRecipeFolds(page);
  const recipe = page.locator("#recipeBox");
  const firstQty = recipe.locator("td[data-q]").first();
  const unitQty = Number((await firstQty.textContent()).replace("×", ""));
  await recipe.locator("input[data-ing]").first().fill("1000");
  const unitCost = Number((await page.inputValue("#f-cost")).replace(/\s/g, ""));
  await page.fill("#f-exp", "50k");

  await page.locator("#f-qty").fill("10");
  await expect(firstQty).toHaveText(`${unitQty * 10}×`);
  await expect(page.locator("#addForm .lot-tag")).toHaveText([" ×10", " ×10"]);
  await expect(page.locator("#f-cost")).toHaveValue(
    new RegExp(`^${String(unitCost * 10).replace(/\B(?=(\d{3})+$)/g, "\\s")}$`),
  );
  await expect(page.locator("#f-exp")).toHaveValue(/^500\s000$/);
  // Unit prices stay per unit.
  await expect(recipe.locator("input[data-ing]").first()).toHaveValue(/^1\s?000$/);

  // Back to one craft divides everything again.
  await page.locator("#f-qty").fill("1");
  await expect(page.locator("#f-exp")).toHaveValue(/^50\s000$/);
  await expect(page.locator("#addForm .lot-tag")).toHaveText(["", ""]);

  // Only a recipe is made several times at once: a bought item has no quantity.
  await page.click('#f-cat button[data-v="resale"]');
  await expect(page.locator("#f-qty")).toBeHidden();
});

test("the preview shows expected profit and margin", async ({ page }) => {
  await openApp(page, { catalog: false });
  await page.selectOption("#f-tax", "0");
  await page.fill("#f-cost", "1.8m");
  await page.fill("#f-exp", "2.6m");
  await expect(page.locator("#f-preview b")).toHaveText(/^800\s000 \(\+44,4\s%\)$/);
  await expect(page.locator("#f-preview b")).toHaveClass(/pos/);
});

test("adding a trade lists it in En cours and resets the form", async ({ page }) => {
  await openApp(page, { catalog: false });
  await addTrade(page, { item: "Kokulte", cat: "resale", cost: "500k", expected: "700k", date: "2026-01-10" });
  await expect(page).toHaveURL(/#en-cours$/);
  await expect(page.locator(".open-row")).toHaveCount(1);
  await expect(page.locator(".open-row")).toContainText("Kokulte");
  await expect(page.locator("#c-open")).toHaveText("1");
  await expect(page.locator("#f-item")).toHaveValue("");
  await expect(page.locator('#f-cat button[data-v="resale"]')).toHaveAttribute("aria-pressed", "true");
});

test("invalid input is refused with a readable message", async ({ page }) => {
  await openApp(page, { catalog: false });
  await page.fill("#f-item", "Kokulte");
  await page.fill("#f-cost", "beaucoup");
  await page.fill("#f-exp", "700k");
  await page.click("#f-submit");
  await expect(page.locator(".toast")).toContainText("Recette : montant illisible");
  await expect(page.locator("#c-all")).toHaveText("0");
});

test("the kamas and rune value before and after forging give the FM cost", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#f-tax", "0");
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await openRecipeFolds(page);
  const recipe = page.locator("#addForm");
  const investment = page.locator("#f-investment");
  await recipe.locator("[data-ing]").first().fill("500k");
  await page.fill("#f-runes", "1000");
  await expect(investment).toContainText(/Investissement\s*501\s000/);
  await expect(recipe.locator("#f-balance")).toHaveText("—");

  // 10m kamas + 3m of runes before, 8m + 2m after: 3m spent on FM, shown as typed.
  await recipe.locator('[data-bal="kb"]').fill("10m");
  await recipe.locator('[data-bal="rb"]').fill("3m");
  await recipe.locator('[data-bal="ka"]').fill("8m");
  await recipe.locator('[data-bal="ra"]').fill("2m");
  await expect(recipe.locator("#f-balance")).toHaveText(/^3\s000\s000$/);
  // The subtraction shows on hovering the cost.
  await expect(recipe.locator("#f-runes")).toHaveAttribute(
    "title",
    /^= \(10\s000\s000 \+ 3\s000\s000\) − \(8\s000\s000 \+ 2\s000\s000\)$/,
  );
  await expect(recipe.locator("#f-runes")).toHaveValue(/^3\s000\s000$/);
  await expect(recipe.locator("#f-runes")).toHaveJSProperty("readOnly", true);
  // The amount shows once: in the cost field, not again in the open fold's header or under the grid.
  await expect(recipe.locator("#f-balance")).toBeHidden();
  // The recipe's cost stays as it is; the two add up to the investment.
  await expect(page.locator("#f-cost")).toHaveValue(/^500\s000$/);
  await expect(investment).toContainText(/3\s500\s000/);
  await page.fill("#f-exp", "4.5m");
  await expect(page.locator("#f-preview b")).toHaveText(/^1\s000\s000 /);

  // The balance covers the whole operation: more crafts don't multiply it.
  await page.locator("#f-qty").fill("10");
  await expect(investment).toContainText(/8\s000\s000/);

  // "After" higher than "before" is flagged and ignored; the cost typed counts, once.
  await recipe.locator('[data-bal="ka"]').fill("20m");
  await expect(recipe.locator("#f-balance")).toHaveText("Après > Avant");
  await expect(recipe.locator("#f-balance")).toBeVisible();
  await expect(investment).toContainText(/5\s001\s000/);

  // Clearing the "after" values goes back to the runes typed directly.
  await recipe.locator('[data-bal="ka"]').fill("");
  await recipe.locator('[data-bal="ra"]').fill("");
  await expect(recipe.locator("#f-runes")).toHaveJSProperty("readOnly", false);
  await expect(investment).toContainText(/5\s001\s000/);
});

test("the FM cost shows under the investment of an open craft", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#f-tax", "0");
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await openRecipeFolds(page);
  const recipe = page.locator("#addForm");
  await recipe.locator("[data-ing]").first().fill("500k");
  await recipe.locator('[data-bal="kb"]').fill("10m");
  await recipe.locator('[data-bal="ka"]').fill("7m");
  await page.fill("#f-exp", "5m");
  await page.click("#f-submit");

  const fm = page.locator(".open-row .c small.fm");
  await expect(fm).toHaveText(/^dont FM 3\sM$/);
  await expect(fm).toHaveAttribute("title", /^3\s000\s000$/);
});

test("the FM cost shows in the history and in the analysis", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#f-tax", "0");
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await openRecipeFolds(page);
  const recipe = page.locator("#addForm");
  await recipe.locator("[data-ing]").first().fill("500k");
  await recipe.locator('[data-bal="kb"]').fill("10m");
  await recipe.locator('[data-bal="ka"]').fill("7m");
  await expect(page.locator("#f-investment")).toContainText(/3\s500\s000/);
  await page.fill("#f-exp", "5m");
  await page.check("#f-sold");
  await page.click("#f-submit");

  await page.click('#tabs a[data-v="historique"]');
  const history = page.locator("#view table.grid");
  await expect(history.locator("thead")).toContainText("dont FM");
  // Short amounts, the exact one on hover.
  await expect(history.locator("tbody td.fm").first()).toHaveText(/^3\sM$/);
  await expect(history.locator("tbody td.fm").first()).toHaveAttribute("title", /^3\s000\s000$/);
  await expect(history.locator("tfoot td.fm")).toHaveAttribute("title", /^3\s000\s000$/);

  await page.click('#tabs a[data-v="analyse"]');
  await expect(page.locator("#view .panel").first()).toContainText(/dont FM 3\s?M · 85,7\s%/);
  const fm = page.locator("#view tr[data-item] td.fm").first();
  await expect(fm).toHaveText(/^3\sM$/);
  await expect(fm).toHaveAttribute("title", /^3\s000\s000$/);
});

test("« Vider » empties the form", async ({ page }) => {
  await openApp(page, { catalog: false });
  await page.fill("#f-item", "Kokulte");
  await page.keyboard.press("Escape");
  await page.click('#f-cat button[data-v="resale"]');
  await page.fill("#f-cost", "1m");
  await page.fill("#f-exp", "1.5m");
  await page.fill("#f-date", "2026-01-10");
  await page.check("#f-sold");
  await page.click("#f-reset");
  await expect(page.locator("#f-item")).toHaveValue("");
  await expect(page.locator("#f-item")).toBeFocused();
  await expect(page.locator("#f-cost")).toHaveValue("");
  await expect(page.locator("#f-exp")).toHaveValue("");
  await expect(page.locator("#f-date")).not.toHaveValue("2026-01-10");
  await expect(page.locator("#f-sold")).not.toBeChecked();
  await expect(page.locator("#f-preview b")).toHaveText("—");
});

test("the ingredients and the FM calculation stay open until their button is clicked again", async ({ page }) => {
  await openApp(page);
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  const ingredients = page.locator('details[data-fold="ing"]');
  const fm = page.locator("#f-fm details");
  await ingredients.locator("summary").click();
  await fm.locator("summary").click();
  // Clicks elsewhere: in the form, in the other fold, and in the rest of the page.
  await page.locator("h2", { hasText: "Nouvelle opération" }).click();
  await page.locator("#f-exp").click();
  await page.locator("[data-ing]").first().click();
  await page.locator('[data-bal="kb"]').click();
  await page.locator('#tabs a[data-v="analyse"]').click();
  await expect(ingredients).toHaveJSProperty("open", true);
  await expect(fm).toHaveJSProperty("open", true);

  await ingredients.locator("summary").click();
  await expect(ingredients).toHaveJSProperty("open", false);
  await expect(fm).toHaveJSProperty("open", true);
  await fm.locator("summary").click();
  await expect(fm).toHaveJSProperty("open", false);
});

test("a typed FM cost is written with separators", async ({ page }) => {
  await openApp(page);
  await page.fill("#f-runes", "100000");
  await page.locator("#f-exp").click();
  await expect(page.locator("#f-runes")).toHaveValue(/^100\s000$/);
});

test("the sold box is ticked by its text, not by the empty rest of its line", async ({ page }) => {
  /** Clicks at the far right of the box's line, then on its text. @param {string} id @param {string} container */
  const clickLineThenText = async (id, container) => {
    const box = page.locator(id);
    const label = page.locator(`label[for="${id.slice(1)}"]`);
    const text = await label.boundingBox();
    const line = await page.locator(container).boundingBox();
    await page.mouse.click(line.x + line.width - 40, text.y + text.height / 2);
    await expect(box).not.toBeChecked();
    await page.mouse.click(text.x + text.width - 5, text.y + text.height / 2);
    await expect(box).toBeChecked();
  };
  await page.setViewportSize({ width: 1280, height: 1000 }); // the whole form, nothing under its footer
  await openApp(page);
  await clickLineThenText("#f-sold", ".form-body");
  await page.click("#f-reset");

  await addTrade(page, { item: "Gelano", cost: "1m", expected: "2m" });
  await page.locator(".open-row .it").first().click();
  await clickLineThenText("#e-sold", "#dlg");
});

test("FM is 0 until typed, and adds up to the investment", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#f-tax", "0");
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  const fm = page.locator("#f-runes");
  const investment = page.locator("#f-investment");
  await expect(fm).toHaveValue("0");
  await expect(investment).toContainText("—");
  await page.fill("#f-cost", "500k");
  await expect(investment).toContainText(/500\s000/);

  // What is typed replaces the 0, whether the field is clicked or reached with Tab.
  await fm.click();
  await page.keyboard.type("1 500 000");
  await expect(fm).toHaveValue("1 500 000");
  await expect(investment).toContainText(/2\s000\s000/);
  await expect(page.locator("#f-cost")).toHaveValue(/^500\s000$/);
  await fm.fill("");
  await page.keyboard.press("Tab");
  await expect(fm).toHaveValue("0");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("300k");
  await expect(fm).toHaveValue("300k");

  // Before / after then fill it.
  await page.locator("#f-fm summary").click();
  await page.locator('[data-bal="kb"]').fill("10m");
  await page.locator('[data-bal="ka"]').fill("9m");
  await expect(fm).toHaveValue(/^1\s000\s000$/);
  await expect(investment).toContainText(/1\s500\s000/);

  await page.click("#f-reset");
  await expect(fm).toHaveValue("0");
});

test("the button in the Recette field opens its ingredients, and the amount can still be typed", async ({ page }) => {
  await openApp(page);
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  const fold = page.locator('details[data-fold="ing"]');
  await fold.locator("summary").click();
  await expect(fold).toHaveJSProperty("open", true);
  await expect(page.locator("[data-ing]").first()).toBeVisible();
  await fold.locator("summary").click();
  await expect(fold).toHaveJSProperty("open", false);
  await page.locator("#f-cost").click();
  await expect(page.locator("#f-cost")).toBeFocused();
  await expect(fold).toHaveJSProperty("open", false);

  // A bought item has no ingredients: nothing to open.
  await page.click('#f-cat button[data-v="resale"]');
  await expect(page.locator("label[for=f-cost]")).toBeVisible();
  await expect(fold).toHaveCount(0);
});

test("the ingredients say how many have no price yet", async ({ page }) => {
  await openApp(page);
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  const missing = page.locator("#f-missing");
  const rows = await page.locator("[data-ing]").count();
  await expect(missing).toHaveText(`${rows} sans prix`);
  await openRecipeFolds(page);
  for (const input of await page.locator("[data-ing]").all()) await input.fill("100");
  await expect(missing).toHaveText("");
});

test("picking an item traded before fills the amounts from last time and shows its last sale", async ({ page }) => {
  await openApp(page, { catalog: false });
  await addTrade(page, {
    item: "Kokulte",
    cat: "resale",
    cost: "500k",
    expected: "700k",
    date: "2026-01-10",
    sold: true,
  });
  await addTrade(page, { item: "Kokulte", cat: "resale", cost: "600k", expected: "800k", date: "2026-02-01" });

  const pick = () => pickCatalogItem(page, "koku", "Kokulte");
  await pick();
  // The latest trade's amounts; the latest sale, which is an older trade.
  await expect(page.locator("#f-cost")).toHaveValue(/^600\s000$/);
  await expect(page.locator("#f-exp")).toHaveValue(/^800\s000$/);
  await expect(page.locator("#f-last")).toBeVisible();
  await expect(page.locator("#f-last")).toHaveText(/^Dernière vente : 700\s000 \(\d\d\/\d\d\/\d\d\)$/);
  await expect(page.locator('#f-cat button[data-v="resale"]')).toHaveAttribute("aria-pressed", "true");

  // An amount typed by hand is kept when the item is picked again.
  await page.fill("#f-cost", "550k");
  await pick();
  await expect(page.locator("#f-cost")).toHaveValue(/^550\s000$/);

  // Another item hides the last sale; « Vider » too.
  await page.fill("#f-item", "Gelano");
  await expect(page.locator("#f-last")).toBeHidden();
  await pick();
  await page.click("#f-reset");
  await expect(page.locator("#f-last")).toBeHidden();
  await expect(page.locator("#f-cost")).toHaveValue("");
});

test("picking a craft made before brings back its number of crafts and cost", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#f-tax", "0");
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await openRecipeFolds(page);
  const recipe = page.locator("#recipeBox");
  await recipe.locator("input[data-ing]").first().fill("1000");
  await page.locator("#f-qty").fill("10");
  await page.fill("#f-exp", "5m");
  const cost = await page.inputValue("#f-cost");
  await page.click("#f-submit");
  await expect(page.locator(".toast")).toContainText("Cape d'Ogivol ajouté");

  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await expect(page.locator("#f-qty")).toHaveValue("10");
  await expect(page.locator("#f-cost")).toHaveValue(cost);
  await expect(page.locator("#f-exp")).toHaveValue(/^5\s000\s000$/);
  // Same prices, same cost: nothing to choose, and the cost follows the recipe.
  const useComputed = recipe.getByRole("button", { name: "Utiliser le coût calculé" });
  await expect(useComputed).toBeHidden();
  await openRecipeFolds(page);
  await recipe.locator("input[data-ing]").first().fill("2000");
  await expect(page.locator("#f-cost")).not.toHaveValue(cost);

  // Once prices have changed, the cost is last time's and the computed cost one click away.
  await page.fill("#f-exp", "5m");
  await page.fill("#f-cost", "1m");
  await page.click("#f-submit");
  await expect(page.locator("#f-item")).toHaveValue("");
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await expect(page.locator("#f-cost")).toHaveValue(/^1\s000\s000$/);
  await expect(useComputed).toBeVisible();
  await expect(page.locator("#f-last")).toBeHidden();
});

test("coming back to the item field at once keeps its suggestions open", async ({ page }) => {
  await openApp(page, { catalog: false });
  await addTrade(page, { item: "Kokulte", cat: "resale", cost: "500k", expected: "700k" });
  await page.fill("#f-item", "koku");
  await expect(page.locator("#f-item-list")).toBeVisible();
  // Leaving the field closes the list 150 ms later; typing in it again before then keeps it.
  await page.locator("#f-item").evaluate((input) => {
    input.blur();
    input.focus();
  });
  await page.waitForTimeout(300);
  await expect(page.locator("#f-item-list")).toBeVisible();
});

test("the refused fields are marked and the first is focused, until corrected or emptied", async ({ page }) => {
  await openApp(page, { catalog: false });
  await page.fill("#f-item", "Kokulte");
  await page.keyboard.press("Escape");
  await page.fill("#f-exp", "beaucoup");
  await page.click("#f-submit");
  await expect(page.locator("#addForm [aria-invalid=true]")).toHaveCount(2);
  await expect(page.locator("#f-cost")).toBeFocused();
  await page.fill("#f-cost", "1m");
  await expect(page.locator("#f-cost")).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#f-exp")).toHaveAttribute("aria-invalid", "true");
  await page.click("#f-reset");
  await expect(page.locator("#addForm [aria-invalid=true]")).toHaveCount(0);
});

test("Ajouter stays in view with a long recipe, and every field can be reached", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page);
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await openRecipeFolds(page);
  await expect(page.locator("#f-submit")).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#f-preview")).toBeInViewport({ ratio: 1 });
  const covered = await page.locator("#f-sold").evaluate((input) => {
    input.focus();
    const field = input.getBoundingClientRect();
    return field.bottom > document.querySelector(".form-foot").getBoundingClientRect().top;
  });
  expect(covered, "the footer covers the focused field").toBe(false);
  await expect(page.locator("#f-submit")).toBeInViewport({ ratio: 1 });
});

test("the amounts of a long recipe slide under the profit and Ajouter, not over them", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page);
  await pickCatalogItem(page, "sangle ouare", "Sangle Ouare");
  await openRecipeFolds(page);
  // Every position on the way down: which amount meets the footer depends on the scrolling.
  const over = await page.evaluate(() => {
    const body = document.querySelector(".form-body");
    const foot = document.querySelector(".form-foot");
    const found = new Set();
    let overlaps = 0;
    for (let top = 0; top <= body.scrollHeight - body.clientHeight; top += 10) {
      body.scrollTop = top;
      const box = foot.getBoundingClientRect();
      for (const el of body.querySelectorAll(".sum label, .sum input, .sum summary")) {
        const { left, right, top: y1, bottom: y2 } = el.getBoundingClientRect();
        const y = (Math.max(y1, box.top) + Math.min(y2, box.bottom)) / 2;
        if (y1 >= box.bottom || y2 <= box.top || right === left) continue;
        overlaps++;
        const hit = document.elementFromPoint((left + right) / 2, y);
        if (!foot.contains(hit)) found.add(el.id || el.textContent.trim() || el.tagName);
      }
    }
    return { overlaps, found: [...found] };
  });
  expect(over.overlaps, "nothing met the footer: the recipe is too short for this test").toBeGreaterThan(0);
  expect(over.found, "shown over the footer").toEqual([]);
});

test("a price remembered from an earlier craft fills the cost of the next item at once", async ({ page }) => {
  await openApp(page);
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await openRecipeFolds(page);
  await page.locator("#recipeBox input[data-ing]").first().fill("1000");
  const cost = await page.inputValue("#f-cost");
  // Another item: its own cost, and nothing left of the one before.
  await page.fill("#f-item", "Objet hors catalogue");
  await expect(page.locator("#recipeBox")).toBeHidden();
  await expect(page.locator("#f-cost")).toHaveValue("");
  await pickCatalogItem(page, "cape d og", "Cape d'Ogivol");
  await openRecipeFolds(page);
  await page.locator("#recipeBox input[data-ing]").first().fill("1000");
  await page.fill("#f-exp", "5m");
  await page.click("#f-submit");
  await expect(page.locator("#f-item")).toHaveValue("");
  await page.fill("#f-item", "Cape d'Ogivol");
  await expect(page.locator("#f-cost")).toHaveValue(cost);
});

test("a craft outside the catalog can have FM too", async ({ page }) => {
  await openApp(page, { catalog: false });
  await page.fill("#f-item", "Objet hors catalogue");
  await page.fill("#f-cost", "1m");
  await page.fill("#f-runes", "200k");
  await page.fill("#f-exp", "2m");
  await page.click("#f-submit");
  await expect(page.locator(".open-row")).toContainText(/dont FM 200\s?k/);
  await page.locator(".open-row").getByRole("button", { name: "Refaire" }).click();
  await expect(page.locator("#f-cost")).toHaveValue(/^1\s000\s000$/);
  await expect(page.locator("#f-runes")).toHaveValue(/^200\s000$/);
  await expect(page.locator("#f-investment")).toContainText(/1\s200\s000/);
});
