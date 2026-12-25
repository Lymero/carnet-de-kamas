/**
 * @file The rules of the "Nouvelle opération" form: what an entry costs, and how its amounts
 * follow from the recipe, the item picked and past trades. No DOM: the form (ui/entry-form.js)
 * passes on what is typed and shows the result.
 *
 * What the trade cost is in two parts, and their sum is its investment: the recipe's cost (a
 * craft) or the purchase price (a bought item), then FM, often 0.
 *
 * An amount typed is a number, NaN when unreadable, and null when its field is empty.
 */

import { CATEGORY, LOT_MAX } from "../config.js";
import { balanceCost } from "./fm.js";
import { isKamas } from "./kamas.js";
import { profit } from "./trade.js";

/** @typedef {import("./trade.js").Trade} Trade */
/** @typedef {import("./fm.js").FmBalance} FmBalance */
/** @typedef {Array<[id: number, quantity: number]>} Recipe  ingredients of one craft */
/** @typedef {{id: number, recipe: Recipe}} CraftItem */
/** @typedef {Pick<Trade, "hdvTax"|"repriced">} Tax */

/**
 * Cost of one craft from unit prices.
 * @param {Recipe} recipe
 * @param {(id: number) => number|null|undefined} priceOf  unit price lookup; missing prices count as 0
 * @returns {{total: number, missing: number}} `missing` = ingredients without a price
 */
export function recipeCost(recipe, priceOf) {
  let total = 0;
  let missing = 0;
  for (const [id, quantity] of recipe) {
    const price = priceOf(id);
    if (price == null) missing += 1;
    else total += price * quantity;
  }
  return { total, missing };
}

/** @param {unknown} n @returns {n is number} */
const isCraftCount = (n) => Number.isInteger(n) && Number(n) >= 1 && Number(n) <= LOT_MAX;

/**
 * Number of crafts the ingredients recorded with a trade are for.
 * @param {Pick<Trade, "recipe">} trade
 * @param {Recipe} recipe  the item's
 * @returns {number|null} null when they do not tell
 */
function craftsInRecipe(trade, recipe) {
  const [id, perCraft] = recipe[0] ?? [];
  const used = trade.recipe?.find(([i]) => i === id)?.[1];
  const n = used && perCraft ? used / perCraft : NaN;
  return isCraftCount(n) ? n : null;
}

/**
 * Number of crafts a past trade recorded: its lot size, or for a trade saved before lots had
 * one, what its ingredients are for.
 * @param {Pick<Trade, "qty"|"recipe">} trade
 * @param {Recipe} recipe  the item's
 * @returns {number|null} null when the trade does not tell
 */
export const craftsIn = (trade, recipe) => trade.qty ?? craftsInRecipe(trade, recipe);

/**
 * A past trade's investment in the entry's two parts. An FM cost above it (an investment
 * edited since) cannot be taken out: the whole is then the cost.
 * @param {Pick<Trade, "cost"|"runes">} trade
 */
export const splitCost = ({ cost, runes = 0 }) =>
  isKamas(cost - runes) ? { cost: cost - runes, runes } : { cost, runes: 0 };

export class EntryDraft {
  /** The type stays from one entry to the next. @type {Trade["cat"]} */
  cat = CATEGORY.CRAFT;

  /** The player chose the type for this entry: picking an item no longer changes it. */
  catChosen = false;
  /** The recipe's cost or the purchase price, for the whole lot. @type {number|null} */
  cost = null;
  /** @type {number|null} */
  expected = null;
  /** The purchase price, kept while the type is switched to a craft and back. @type {number|null} */
  bought = null;
  /** The item when the catalog has its recipe. @type {CraftItem|null} */
  craftItem = null;
  /**
   * Unit prices typed or filled for this item. Null: the field was emptied, so the price
   * remembered from earlier trades no longer counts either.
   * @type {Record<string, number|null>}
   */
  unitPrices = {};
  /** The FM cost typed; the balance, once it gives one, counts instead. */
  runes = 0;
  /** @type {FmBalance} */
  balance = {};
  /** Number of crafts: multiplies the ingredient quantities. Unit prices stay per unit; FM is a total. */
  qty = 1;
  /** Turns off once the cost is typed by hand. */
  costFollowsRecipe = true;
  /**
   * The amounts filled in, not typed: the next item picked may replace them.
   * @type {{cost?: number|null, expected?: number, runes?: number}}
   */
  prefilled = {};

  /** @param {() => Record<string, number>} rememberedPrices  last unit price per ingredient id */
  constructor(rememberedPrices) {
    this.rememberedPrices = rememberedPrices;
  }

  /** Forgets everything typed, apart from the type. */
  clear() {
    Object.assign(this, new EntryDraft(this.rememberedPrices), { cat: this.cat });
  }

  // ----- what follows from what is typed -----

  /** Priced from what it was bought for, instead of a recipe. */
  get buying() {
    return this.cat === CATEGORY.RESALE;
  }

  /** The item whose recipe prices the entry; null for a bought item or without a recipe. */
  get crafted() {
    return this.buying ? null : this.craftItem;
  }

  /** @param {number|string} id @returns {number|null|undefined} */
  priceOf(id) {
    return id in this.unitPrices ? this.unitPrices[id] : this.rememberedPrices()[id];
  }

  /** What the ingredients cost, for all the crafts. */
  get ingredientsTotal() {
    return this.craftItem ? recipeCost(this.craftItem.recipe, (id) => this.priceOf(id)).total * this.qty : 0;
  }

  /** How many ingredients have no price yet. */
  get missingPrices() {
    return this.crafted ? recipeCost(this.crafted.recipe, (id) => this.priceOf(id)).missing : 0;
  }

  /** FM cost of the whole entry: from the balance when it gives one, else as typed. */
  get fmTotal() {
    return balanceCost(this.balance) ?? this.runes;
  }

  /** The cost plus FM; NaN until the cost is readable. */
  get investment() {
    return isKamas(this.cost) ? this.cost + this.fmTotal : NaN;
  }

  /** The recipe gives another cost than the one typed: worth offering. */
  get offersComputedCost() {
    const computed = this.crafted ? this.ingredientsTotal : 0;
    return !this.costFollowsRecipe && computed > 0 && computed !== this.cost;
  }

  /** The planned profit, after tax; null until both amounts are readable. @param {Tax} tax */
  plannedProfit(tax) {
    const { investment: cost, expected } = this;
    if (Number.isNaN(cost) || expected == null || Number.isNaN(expected)) return null;
    return profit({ cost, expected, sold: false, soldPrice: null, ...tax });
  }

  // ----- typing -----

  /** @param {number|null} amount */
  typeCost(amount) {
    this.cost = amount;
    if (this.craftItem) this.costFollowsRecipe = false;
  }

  /** @param {number|null} amount */
  typeRunes(amount) {
    this.runes = isKamas(amount) ? amount : 0;
  }

  /** @param {keyof FmBalance} key @param {number|null} amount */
  typeBalance(key, amount) {
    if (isKamas(amount)) this.balance[key] = amount;
    else delete this.balance[key];
  }

  /** An unreadable or negative price counts as none. @param {string} id @param {number|null} amount */
  typeUnitPrice(id, amount) {
    this.unitPrices[id] = isKamas(amount) ? amount : null;
    this.#followRecipe();
  }

  /** Fills unit prices, and the cost from them. @param {Record<string, number>} prices */
  setUnitPrices(prices) {
    Object.assign(this.unitPrices, prices);
    this.useComputedCost();
  }

  /** Brings back the cost computed from the recipe. */
  useComputedCost() {
    this.costFollowsRecipe = true;
    this.#followRecipe();
  }

  /**
   * Changes the number of crafts. Ingredient quantities, the computed cost, and the cost and
   * planned sale already typed follow; the FM cost, a total, does not.
   * @param {number} n  ignored unless a possible number of crafts
   */
  setQuantity(n) {
    if (!isCraftCount(n) || n === this.qty) return;
    const ratio = n / this.qty;
    this.qty = n;
    if (isKamas(this.expected)) this.expected = Math.round(this.expected * ratio);
    if (!this.costFollowsRecipe && isKamas(this.cost)) this.cost = Math.round(this.cost * ratio);
    this.#followRecipe();
  }

  /** @param {Trade["cat"]} cat */
  setCategory(cat) {
    const wasBuying = this.buying;
    // A craft's cost, computed or copied from the last one, is not a purchase price.
    const typed = this.#costTyped();
    this.cat = cat;
    if (this.buying && !wasBuying) {
      if (!typed) this.cost = this.bought;
    } else if (wasBuying && this.crafted) {
      this.bought = this.cost;
      this.costFollowsRecipe = true;
      this.#fillComputedCost();
    }
  }

  /**
   * The item typed changed. What was filled for the one before goes; what was typed stays.
   * @param {CraftItem|null} craftItem  null when the catalog has no recipe for it
   * @returns {boolean} false when it is the same item as before
   */
  setItem(craftItem) {
    if (craftItem?.id === this.craftItem?.id) return false;
    const typed = this.#costTyped();
    this.craftItem = craftItem;
    this.unitPrices = {};
    this.qty = 1;
    this.costFollowsRecipe = !typed;
    if (this.runes === this.prefilled.runes) this.runes = 0;
    if (!this.buying && !typed) this.#fillComputedCost(); // the prices remembered from earlier trades
    return true;
  }

  // ----- past trades -----

  /**
   * Fills the cost, FM and planned sale from the latest trade of the item picked, and for a
   * craft, its number of crafts; amounts typed are kept. The cost is the one paid then, so it
   * only follows the recipe if the prices still give the same. A craft's cost is never copied
   * to a bought item, nor the other way round.
   * @param {Trade} last
   */
  prefill(last) {
    const free = (/** @type {"cost"|"expected"} */ key) =>
      this[key] == null || Object.is(this[key], this.prefilled[key]);
    const sameType = last.cat === this.cat;
    const qty = this.crafted && sameType ? craftsIn(last, this.crafted.recipe) : null;
    if (qty && free("cost") && free("expected")) this.qty = qty;
    if (free("cost") && isKamas(last.cost) && sameType) {
      const { cost, runes } = splitCost(last);
      this.cost = this.prefilled.cost = cost;
      this.runes = this.prefilled.runes = runes;
      this.balance = {};
      if (this.crafted) this.costFollowsRecipe = cost === this.ingredientsTotal;
    }
    if (free("expected") && isKamas(last.expected)) this.expected = this.prefilled.expected = last.expected;
  }

  /**
   * Starts again from a past trade ("Refaire"): same item, type and planned price. A craft keeps
   * its number of crafts and FM cost; ingredients take the remembered prices, else the ones paid
   * then. Its cost follows the recipe when it did on that trade, else it is the amount typed
   * then. A bought item keeps its purchase price and FM cost.
   * @param {Trade} trade
   * @param {CraftItem|null} craftItem  the trade's item, when the catalog has its recipe
   */
  fill(trade, craftItem) {
    this.clear();
    this.setCategory(trade.cat);
    this.setItem(craftItem);
    this.expected = trade.expected;
    const { cost, runes } = splitCost(trade);
    this.costFollowsRecipe = false;
    if (this.crafted) {
      const { recipe } = this.crafted;
      this.qty = craftsIn(trade, recipe) ?? 1;
      if (trade.recipe?.length) {
        const remembered = this.rememberedPrices();
        for (const [id, , price] of trade.recipe) {
          if (price != null && remembered[id] == null) this.unitPrices[id] = price;
        }
        const paid = trade.recipe.reduce((sum, [, quantity, price]) => sum + quantity * (price ?? 0), 0);
        // Not when the lot size was corrected since: the ingredients recorded are for another one.
        this.costFollowsRecipe = paid === cost && (craftsInRecipe(trade, recipe) ?? this.qty) === this.qty;
      }
    }
    this.cost = (this.costFollowsRecipe && this.ingredientsTotal) || cost;
    this.runes = this.prefilled.runes = runes;
  }

  // ----- the trade -----

  /**
   * The trade to record; its amounts are refused by `tradeProblems` while unreadable.
   * @param {{item: string, date: string, tax: Tax, soldOn: string|null}} rest  `soldOn`: the
   *   sale date when it is already sold, at the planned price
   * @returns {Omit<Trade, "id">}
   */
  toTrade({ item, date, tax, soldOn }) {
    const expected = this.expected ?? NaN;
    const sold = soldOn !== null;
    /** @type {Omit<Trade, "id">} */
    const trade = {
      date,
      item,
      cat: this.cat,
      cost: this.investment,
      expected,
      sold,
      soldPrice: sold ? expected : null,
      soldDate: soldOn,
      ...tax,
    };
    if (this.fmTotal || this.crafted) trade.runes = this.fmTotal;
    if (this.crafted) {
      trade.recipe = this.crafted.recipe.map(([id, quantity]) => [id, quantity * this.qty, this.priceOf(id) ?? null]);
      if (this.qty > 1) trade.qty = this.qty;
    }
    return trade;
  }

  /** The cost was typed by hand: neither empty, computed from the recipe nor filled in. */
  #costTyped() {
    const computed = this.crafted && this.costFollowsRecipe && this.cost === this.ingredientsTotal;
    return this.cost != null && !Object.is(this.cost, this.prefilled.cost) && !computed;
  }

  /** Fills the cost computed from the recipe; without any price, it stays empty. */
  #fillComputedCost() {
    this.cost = this.prefilled.cost = this.ingredientsTotal || null;
  }

  /** Updates the cost if it is the recipe's. */
  #followRecipe() {
    if (this.costFollowsRecipe && this.crafted) this.cost = this.ingredientsTotal || null;
  }
}
