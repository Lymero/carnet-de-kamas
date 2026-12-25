import { test } from "node:test";
import assert from "node:assert/strict";
import { EntryDraft, craftsIn, splitCost } from "../src/js/domain/entry-draft.js";
import { tradeProblems } from "../src/js/domain/trade.js";

const CAPE = { id: 1, recipe: /** @type {[number, number][]} */ ([[10, 3], [20, 1]]) }; // prettier-ignore
const HAT = { id: 2, recipe: /** @type {[number, number][]} */ ([[30, 2]]) };
const NO_TAX = { hdvTax: 0 };

/** @param {Record<string, number>} [prices] */
const draftWith = (prices = {}) => new EntryDraft(() => prices);

/** A past trade. @param {Partial<import("../src/js/domain/trade.js").Trade>} fields */
const past = (fields) => ({
  id: "t1",
  date: "2026-11-18",
  item: "Cape d'Ogivol",
  cat: /** @type {"craft"} */ ("craft"),
  cost: 5_000,
  expected: 9_000,
  sold: false,
  soldPrice: null,
  soldDate: null,
  hdvTax: 0,
  ...fields,
});

const crafting = (prices = { 10: 1_000, 20: 2_000 }) => {
  const draft = draftWith(prices);
  draft.setItem(CAPE);
  return draft;
};

test("a craft costs its ingredients, at the prices typed, else the remembered ones", () => {
  const draft = crafting({ 10: 1_000 });
  assert.equal(draft.cost, 3_000);
  assert.equal(draft.missingPrices, 1);
  draft.typeUnitPrice("20", 500);
  assert.deepEqual([draft.cost, draft.missingPrices], [3_500, 0]);
  draft.typeUnitPrice("10", null);
  assert.deepEqual([draft.cost, draft.missingPrices], [500, 1], "an emptied price no longer counts");
  draft.typeUnitPrice("20", NaN);
  assert.equal(draft.cost, null, "no price at all: no cost");
});

test("a cost typed by hand stops following the recipe until asked again", () => {
  const draft = crafting();
  assert.equal(draft.offersComputedCost, false);
  draft.typeCost(4_000);
  draft.typeUnitPrice("10", 2_000);
  assert.equal(draft.cost, 4_000);
  assert.equal(draft.offersComputedCost, true);
  draft.useComputedCost();
  assert.equal(draft.cost, 8_000);
  assert.equal(draft.offersComputedCost, false);
  draft.typeCost(4_000);
  draft.setUnitPrices({ 10: 3_000 });
  assert.equal(draft.cost, 11_000, "prices read from screenshots fill the cost");
});

test("the number of crafts multiplies the cost and the planned sale, never the FM", () => {
  const draft = crafting();
  draft.expected = 9_000;
  draft.typeRunes(700);
  draft.setQuantity(10);
  assert.deepEqual([draft.cost, draft.expected, draft.investment], [50_000, 90_000, 50_700]);
  for (const n of [0, 1.5, NaN, 10_000]) draft.setQuantity(n);
  assert.equal(draft.qty, 10, "impossible quantities are ignored");
  draft.typeCost(40_000);
  draft.setQuantity(5);
  assert.deepEqual([draft.cost, draft.expected], [20_000, 45_000], "a typed cost follows too");
});

test("the balance replaces the FM typed once it gives a cost", () => {
  const draft = draftWith();
  draft.typeCost(1_000);
  draft.typeRunes(50);
  draft.typeBalance("kb", 900);
  assert.equal(draft.investment, 1_050, "half a balance gives nothing");
  draft.typeBalance("ka", 600);
  assert.equal(draft.investment, 1_300);
  draft.typeBalance("ka", 2_000);
  assert.equal(draft.investment, 1_050, "after higher than before");
  draft.typeBalance("ka", NaN);
  draft.typeRunes(NaN);
  assert.equal(draft.investment, 1_000);
});

test("changing item replaces what was filled in and keeps what was typed", () => {
  const draft = crafting({ 10: 1_000, 20: 2_000, 30: 400 });
  assert.equal(draft.setItem(CAPE), false);
  assert.equal(draft.setItem(HAT), true);
  assert.equal(draft.cost, 800);
  draft.typeCost(7_777);
  draft.setItem(CAPE);
  assert.equal(draft.cost, 7_777);
  assert.equal(draft.offersComputedCost, true);
  draft.setItem(null);
  assert.deepEqual([draft.cost, draft.crafted], [7_777, null]);
});

test("switching type keeps the purchase price apart from the recipe's cost", () => {
  const draft = crafting();
  draft.setCategory("resale");
  assert.deepEqual([draft.cost, draft.crafted, draft.missingPrices], [null, null, 0], "a craft's cost is not a price");
  draft.typeCost(6_000);
  draft.setCategory("craft");
  assert.equal(draft.cost, 5_000);
  draft.setCategory("resale");
  assert.equal(draft.cost, 6_000);
});

test("the planned profit is after tax, and null until both amounts are readable", () => {
  const draft = draftWith();
  draft.typeCost(1_000);
  assert.equal(draft.plannedProfit(NO_TAX), null);
  draft.expected = NaN;
  assert.equal(draft.plannedProfit(NO_TAX), null);
  draft.expected = 2_000;
  assert.equal(draft.plannedProfit({ hdvTax: 2 }), 960);
  draft.typeCost(null);
  assert.equal(draft.plannedProfit(NO_TAX), null);
});

test("picking an item brings back its last trade, except for amounts typed", () => {
  const draft = crafting({});
  draft.prefill(past({ cost: 50_300, runes: 300, expected: 90_000, qty: 10 }));
  assert.deepEqual([draft.qty, draft.cost, draft.fmTotal, draft.expected], [10, 50_000, 300, 90_000]);
  assert.equal(draft.costFollowsRecipe, false, "today's prices give another cost");
  draft.setItem(HAT);
  assert.deepEqual([draft.qty, draft.cost, draft.fmTotal], [1, null, 0], "what was filled in goes");

  draft.typeCost(1_234);
  draft.prefill(past({ cost: 50_000, qty: 10 }));
  assert.deepEqual([draft.qty, draft.cost], [1, 1_234]);

  const bought = draftWith();
  bought.setCategory("resale");
  bought.prefill(past({}));
  assert.deepEqual([bought.cost, bought.expected], [null, 9_000], "a craft's cost is not a purchase price");
});

test("Refaire keeps the crafts, FM and planned price, and follows the recipe if the trade did", () => {
  const trade = past({ cost: 50_300, runes: 300, expected: 90_000, qty: 10, recipe: [[10, 30, 1_000], [20, 10, 2_000]] }); // prettier-ignore
  const draft = draftWith({ 10: 1_100 });
  draft.typeCost(9);
  draft.fill(trade, CAPE);
  assert.deepEqual([draft.qty, draft.fmTotal, draft.expected], [10, 300, 90_000]);
  assert.equal(draft.cost, 53_000, "the remembered price, else the one paid then");

  draft.fill({ ...trade, cost: 40_300 }, CAPE);
  assert.equal(draft.cost, 40_000, "a cost typed by hand stays");
  assert.equal(draft.offersComputedCost, true);

  draft.fill(past({ cat: "resale", cost: 1_200, runes: 200 }), null);
  assert.deepEqual([draft.cat, draft.cost, draft.fmTotal], ["resale", 1_000, 200]);
});

test("Refaire uses the lot size as corrected since, like picking the item does", () => {
  // Ten crafts recorded, then corrected to fewer in the edit dialog: the recipe still says ten.
  for (const qty of [5, 1]) {
    const trade = past({ cost: 50_000, expected: 90_000, qty, recipe: [[10, 30, 1_000], [20, 10, 2_000]] }); // prettier-ignore
    const again = draftWith();
    again.fill(trade, CAPE);
    const picked = crafting({});
    picked.prefill(trade);
    for (const draft of [again, picked]) assert.deepEqual([draft.qty, draft.cost], [qty, 50_000]);
  }
});

test("craftsIn falls back on the ingredients of trades saved before lots had a size", () => {
  assert.equal(craftsIn({ qty: 4, recipe: [[10, 30, null]] }, CAPE.recipe), 4);
  assert.equal(craftsIn({ recipe: [[10, 30, null]] }, CAPE.recipe), 10);
  assert.equal(craftsIn({ recipe: [[10, 31, null]] }, CAPE.recipe), null);
  assert.equal(craftsIn({}, CAPE.recipe), null);
});

test("splitCost keeps the whole cost when FM is above it", () => {
  assert.deepEqual(splitCost({ cost: 500, runes: 200 }), { cost: 300, runes: 200 });
  assert.deepEqual(splitCost({ cost: 100, runes: 200 }), { cost: 100, runes: 0 });
});

test("toTrade records the lot, its ingredients and FM", () => {
  const draft = crafting({ 10: 1_000 });
  draft.setQuantity(2);
  draft.typeRunes(100);
  draft.expected = 9_000;
  const trade = draft.toTrade({ item: "Cape", date: "2026-11-18", tax: { hdvTax: 2 }, soldOn: "2026-11-19" });
  assert.deepEqual(trade, {
    date: "2026-11-18",
    item: "Cape",
    cat: "craft",
    cost: 6_100,
    expected: 9_000,
    sold: true,
    soldPrice: 9_000,
    soldDate: "2026-11-19",
    hdvTax: 2,
    runes: 100,
    recipe: [
      [10, 6, 1_000],
      [20, 2, null],
    ],
    qty: 2,
  });
  draft.clear();
  const empty = draft.toTrade({ item: "Cape", date: "2026-11-18", tax: NO_TAX, soldOn: null });
  assert.deepEqual(
    tradeProblems(empty).map((p) => p.field),
    ["cost", "expected"],
    "empty amounts are refused",
  );
});
