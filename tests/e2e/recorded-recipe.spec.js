// The recipe recorded with a craft, shown when editing it.
import { expect, installFakeDesktop, openApp, test } from "./fixtures.js";

/** Opens the edit dialog of a craft with this recipe. */
async function openCraft(page, extra) {
  const craft = { date: "2026-12-25", item: "Sangle Ouare", cat: "craft", expected: 11_800_000, sold: false };
  const text = JSON.stringify({ version: 1, trades: { x: { ...craft, ...extra } }, prices: {} });
  await installFakeDesktop(page, { text });
  await openApp(page);
  await page.locator(".open-row b").click();
}

test("each ingredient has its quantity, unit price and total, then comes the FM", async ({ page }) => {
  await openCraft(page, {
    cost: 3_250_000,
    // The last one had no price when the craft was recorded.
    recipe: [
      [9281, 10, 104_000],
      [14928, 70, 3_000],
      [9281, 2, null],
    ],
    runes: 2_000_000,
    fmSessions: [
      { date: "2026-12-25", amount: 1_500_000 },
      { date: "2026-12-26", amount: 500_000 },
    ],
  });
  const table = page.getByRole("table", { name: "Recette enregistrée" });
  const lines = table.locator("tbody tr");
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(0).locator("td")).toHaveText(["10×", /\S/, /^104\s000$/, /^1\s040\s000$/]);
  await expect(lines.nth(1).locator("td")).toHaveText(["70×", /\S/, /^3\s000$/, /^210\s000$/]);
  await expect(lines.nth(2).locator("td")).toHaveText(["2×", /\S/, "—", "—"]);
  await expect(table.locator("tfoot td").last()).toHaveText(/^2\s000\s000$/);
  await expect(table.locator("tfoot small")).toHaveText(/^1,5\sM le 25\/12\/26, 500\sk le 26\/12\/26$/);
});

for (const [width, height] of [
  [380, 560],
  [1280, 640],
]) {
  test(`the buttons stay in view with a long recipe in a ${width} × ${height} window`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openCraft(page, { cost: 8_000_000, recipe: Array(8).fill([9281, 100, 1_000_000]), runes: 2_000_000 });
    const dialog = page.getByRole("dialog");
    await expect(page.locator("#e-save")).toBeInViewport({ ratio: 1 });
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    // Scrolled to the end, the table is above the buttons, not behind them.
    await dialog.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const table = await page.locator(".recipe").boundingBox();
    const save = await page.locator("#e-save").boundingBox();
    expect(table.y + table.height).toBeLessThan(save.y);
  });
}
