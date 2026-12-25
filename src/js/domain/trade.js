/**
 * @file The Trade entity: its shape, validation and derived values. Pure functions only.
 *
 * A trade is one item bought or crafted to be sold at the auction house (HDV).
 * The full field reference is in docs/DATA-MODEL.md.
 */

import { CATEGORY, HDV_TAX, ITEM_NAME_MAX, LOT_MAX, PRICE_CHANGE_TAX, SCHEMA_VERSION } from "../config.js";
import { isIsoDate } from "./dates.js";
import { normalizeFmSessions, splitFmSessions } from "./fm.js";
import { isKamas } from "./kamas.js";

/**
 * One ingredient line of a craft, frozen at the time of the craft.
 * @typedef {[ingredientId: number, quantity: number, unitPrice: number|null]} RecipeLine
 */

/**
 * @typedef {Object} Trade
 * @property {string} id            Document id in the `trades` collection.
 * @property {string} date          ISO date the item was crafted or bought.
 * @property {string} item          Item name as the player typed or picked it.
 * @property {"craft"|"resale"} cat Craft, or Achat: bought, for `cost` − `runes`.
 * @property {number} cost          Kamas invested (whole number, ≥ 0).
 * @property {number} expected      Price the player plans to sell at.
 * @property {boolean} sold         Whether the item has been sold.
 * @property {number|null} soldPrice Actual sale price, set when sold.
 * @property {string|null} soldDate ISO date of the sale, when known.
 * @property {number} hdvTax        Auction-house tax paid, in percent of the price: 2 when the
 *                                  item was listed, 1 when its price was updated before Dofus 3.8,
 *                                  0 for none (see `auctionTax` and `HDV_TAX`).
 * @property {true} [repriced]      The item was listed at `expected`, then its price was updated to
 *                                  the one it sold at, which is taxed too. Only with the listing tax.
 * @property {RecipeLine[]} [recipe] Ingredient breakdown, for crafts priced with the recipe helper.
 * @property {number} [runes]       Kamas spent on runes / forgemagie, part of `cost`.
 * @property {import("./fm.js").FmSession[]} [fmSessions] How `runes` was spent, one entry per
 *                                  sitting, when sessions were added; they add up to `runes`.
 * @property {number} [qty]         Number of items in the lot (×10 crafts), when more than one, or
 *                                  when corrected to one.
 *                                  `cost`, `expected`, `runes` and `soldPrice` are for the whole lot.
 * @property {string} [source]      Where the row came from: "sheet" for imported rows.
 * @property {string} [updatedAt]   ISO timestamp of the last write.
 * @property {number} [schemaVersion]
 */

/**
 * Builds a Trade from a stored document, filling defaults for documents written
 * by older versions of the app. Never throws: unknown shapes become safe values.
 *
 * Stored data is treated as untrusted (anyone with write access, or a script,
 * can put anything in the database), so every field the UI renders is checked
 * for type and shape here, not only escaped at render time.
 * @param {string} id
 * @param {unknown} data  a trade document; anything else counts as an empty one, so that one
 *   damaged entry shows as "(sans nom)" instead of hiding all the others
 * @returns {Trade}
 */
export function normalizeTrade(id, data) {
  const isDocument = data !== null && typeof data === "object" && !Array.isArray(data);
  const raw = /** @type {Record<string, unknown>} */ (isDocument ? data : {});
  const num = (/** @type {unknown} */ v, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  const sold = raw.sold === true;
  /** @type {Trade} */
  const trade = {
    ...raw,
    id,
    date: isIsoDate(raw.date) ? raw.date : "1970-01-01",
    item: typeof raw.item === "string" ? raw.item : "(sans nom)",
    cat: raw.cat === CATEGORY.RESALE ? CATEGORY.RESALE : CATEGORY.CRAFT,
    cost: num(raw.cost),
    expected: num(raw.expected),
    sold,
    soldPrice: sold ? num(raw.soldPrice, num(raw.expected)) : null,
    soldDate: sold && isIsoDate(raw.soldDate) ? raw.soldDate : null,
    // Absent on trades recorded before the option existed: no tax.
    hdvTax: TAX_RATES.includes(/** @type {number} */ (raw.hdvTax)) ? /** @type {number} */ (raw.hdvTax) : HDV_TAX.NONE,
  };
  // Optional fields: keep them only when well formed (never write `undefined` back).
  const recipe = normalizeRecipe(raw.recipe);
  if (recipe) trade.recipe = recipe;
  else delete trade.recipe;
  if (typeof raw.runes !== "number" || !Number.isFinite(raw.runes)) delete trade.runes;
  const sessions = normalizeFmSessions(raw.fmSessions, trade.runes);
  if (sessions) trade.fmSessions = sessions;
  else delete trade.fmSessions;
  if (typeof raw.source !== "string") delete trade.source;
  if (raw.repriced !== true || trade.hdvTax !== HDV_TAX.LISTING) delete trade.repriced;
  if (!isLotSize(raw.qty)) delete trade.qty;
  return trade;
}

/**
 * Keeps the well-formed lines of a stored recipe.
 * @param {unknown} raw
 * @returns {RecipeLine[]|null} null when there is no usable line
 */
function normalizeRecipe(raw) {
  if (!Array.isArray(raw)) return null;
  const lines = raw
    .filter(
      (line) =>
        Array.isArray(line) &&
        Number.isInteger(line[0]) &&
        typeof line[1] === "number" &&
        line[1] > 0 &&
        (line[2] == null || (typeof line[2] === "number" && Number.isFinite(line[2]))),
    )
    .map(
      ([ingredientId, quantity, unitPrice]) => /** @type {RecipeLine} */ ([ingredientId, quantity, unitPrice ?? null]),
    );
  return lines.length ? lines : null;
}

/** @typedef {{field: keyof Trade, message: string}} TradeProblem  `message` is user-facing (French) */

/**
 * Checks a trade before it is written: what is wrong, and in which field.
 * @param {Partial<Trade>} t
 * @returns {TradeProblem[]} empty when valid
 */
export function tradeProblems(t) {
  /** @type {TradeProblem[]} */
  const problems = [];
  const add = (/** @type {keyof Trade} */ field, /** @type {string} */ message) => problems.push({ field, message });
  const item = typeof t.item === "string" ? t.item.trim() : "";
  if (!item) add("item", "Indique le nom de l'objet.");
  else if (item.length > ITEM_NAME_MAX) add("item", `Nom trop long (${ITEM_NAME_MAX} caractères au plus).`);
  if (!isIsoDate(t.date)) add("date", "Date invalide.");
  if (!t.cat || !Object.values(CATEGORY).includes(t.cat)) add("cat", "Type inconnu.");
  if (!isKamas(t.cost)) add("cost", "Investissement illisible : écris par ex. 1.8m ou 1 800 000.");
  if (!isKamas(t.expected)) add("expected", "Vente prévue illisible : écris par ex. 2.6m.");
  if (t.sold && !isKamas(t.soldPrice)) add("soldPrice", "Prix de vente illisible.");
  if (t.qty != null && !isLotSize(t.qty)) add("qty", `Quantité invalide : de 1 à ${LOT_MAX}.`);
  if (t.hdvTax != null && !TAX_RATES.includes(t.hdvTax)) add("hdvTax", "Taxe HDV invalide.");
  if (t.soldDate != null && !isIsoDate(t.soldDate)) add("soldDate", "Date de vente invalide.");
  else if (t.soldDate && isIsoDate(t.date) && t.soldDate < t.date) {
    add("soldDate", "La date de vente est avant la date de l'opération.");
  }
  return problems;
}

/**
 * The messages of `tradeProblems`, for callers that don't point at a field.
 * @param {Partial<Trade>} t
 * @returns {string[]} empty when valid
 */
export const validateTrade = (t) => tradeProblems(t).map((problem) => problem.message);

/**
 * Price used for profit: the real sale price once sold, the planned price before.
 * @param {Pick<Trade, "sold"|"soldPrice"|"expected">} t
 * @returns {number}
 */
export function salePrice(t) {
  return t.sold ? (t.soldPrice ?? t.expected) : t.expected;
}

/** The tax rates a trade may carry, in percent. */
const TAX_RATES = Object.values(HDV_TAX);

/** @param {number} amount @param {number} rate in percent @returns {number} whole kamas */
const percentOf = (amount, rate) => Math.round((amount * rate) / 100);

/**
 * Tax on updating a price at the auction house: on the whole new price when it is lowered,
 * on the increase only when it is raised.
 * @param {number} from
 * @param {number} to
 * @returns {number} whole kamas
 */
export function priceChangeTax(from, to) {
  return percentOf(to < from ? to : to - from, PRICE_CHANGE_TAX);
}

/**
 * Auction-house tax paid on the trade: its rate (`hdvTax`, in percent) of the price
 * it sells at, or of the planned price until then. When its price was updated (`repriced`),
 * the listing tax is on the planned price, plus the tax on changing it to the sale price.
 * @param {Pick<Trade, "hdvTax"|"repriced"|"sold"|"soldPrice"|"expected">} t
 * @returns {number} whole kamas
 */
export function auctionTax(t) {
  const rate = t.hdvTax ?? HDV_TAX.NONE;
  if (!t.repriced) return percentOf(salePrice(t), rate);
  return percentOf(t.expected, rate) + priceChangeTax(t.expected, salePrice(t));
}

/**
 * Returns a copy of the trade with another auction-house tax.
 * @template {Partial<Trade>} T
 * @param {T} t
 * @param {Pick<Trade, "hdvTax"|"repriced">} tax
 * @returns {T}
 */
export function withTax(t, { hdvTax, repriced }) {
  const copy = { ...t, hdvTax };
  if (repriced) copy.repriced = true;
  else delete copy.repriced;
  return copy;
}

/**
 * Realised profit for sold trades, expected profit for open ones, after the
 * auction-house tax when it applies.
 * @param {Pick<Trade, "cost"|"hdvTax"|"repriced"|"sold"|"soldPrice"|"expected">} t
 * @returns {number}
 */
export function profit(t) {
  return salePrice(t) - t.cost - auctionTax(t);
}

/** @param {Trade} t */
export const isCraft = (t) => t.cat !== CATEGORY.RESALE;

/** @param {Trade} t */
export const isOpen = (t) => !t.sold;

/**
 * Returns a copy of the trade marked as sold.
 * @param {Trade} t
 * @param {number} price
 * @param {string} dateIso
 * @returns {Trade}
 */
export function markSold(t, price, dateIso) {
  return { ...t, sold: true, soldPrice: price, soldDate: dateIso };
}

/** @param {unknown} n @returns {n is number} */
const isLotSize = (n) => Number.isInteger(n) && /** @type {number} */ (n) >= 1 && /** @type {number} */ (n) <= LOT_MAX;

/**
 * Number of items in the trade's lot (1 unless it says otherwise).
 * @param {Pick<Trade, "qty">} t
 * @returns {number}
 */
export const lotSize = (t) => t.qty ?? 1;

/**
 * Splits a lot in two: `quantity` of its items, sold at `price`, and the rest, still for sale.
 * Cost, planned price and FM spend are shared in proportion to the number of items; the
 * rest gets what the sold part leaves, so the two always add up to the original amounts.
 * Recipe quantities are shared the same way. Selling the whole lot is a plain `markSold`.
 * @param {Trade} t        an open trade
 * @param {number} quantity items sold, from 1 to the lot size
 * @param {number} price   price received for those items
 * @param {string} dateIso
 * @param {string} soldId  id for the sold part (the rest keeps the trade's id)
 * @returns {{sold: Trade, rest: Trade|null}} `rest` is null when the whole lot is sold
 */
export function splitSale(t, quantity, price, dateIso, soldId) {
  const size = lotSize(t);
  if (quantity >= size) return { sold: markSold(t, price, dateIso), rest: null };
  const share = (/** @type {number} */ amount) => Math.round((amount * quantity) / size);
  /** @param {number} n @param {number} part */
  const withQty = (n, part) => {
    /** @type {Trade} */
    const piece = { ...t, qty: n };
    if (n === 1) delete piece.qty;
    piece.cost = part === 0 ? share(t.cost) : t.cost - share(t.cost);
    piece.expected = part === 0 ? share(t.expected) : t.expected - share(t.expected);
    if (t.runes != null) piece.runes = part === 0 ? share(t.runes) : t.runes - share(t.runes);
    if (t.fmSessions) piece.fmSessions = splitFmSessions(t.fmSessions, share)[part];
    if (t.recipe) {
      piece.recipe = t.recipe.map(([id, q, unitPrice]) => {
        const soldQ = (q * quantity) / size;
        return /** @type {RecipeLine} */ ([id, part === 0 ? soldQ : q - soldQ, unitPrice]);
      });
    }
    return piece;
  };
  const sold = markSold({ ...withQty(quantity, 0), id: soldId }, price, dateIso);
  return { sold, rest: withQty(size - quantity, 1) };
}

/**
 * New, collision-resistant document id ("t" + time + random).
 * @param {number} [at]  when the trade is added, in ms
 * @returns {string}
 */
export function newTradeId(at = Date.now()) {
  return `t${at.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * When the trade was added, read back from its id (see newTradeId), in ms; 0 for an id
 * in another format, which then counts as older than any trade added since.
 * @param {Pick<Trade, "id">} t
 * @returns {number}
 */
export function addedAt(t) {
  const match = /^t([0-9a-z]{8})[0-9a-z]{1,5}$/.exec(t.id ?? "");
  return match ? parseInt(match[1], 36) : 0;
}

/**
 * Sort key for "by date": the trade date, then the order trades were added that day,
 * so a trade just added comes first among its date's trades when newest come first.
 * @param {Pick<Trade, "id"|"date">} t
 * @returns {string}
 */
export function dateOrder(t) {
  return `${t.date}|${String(addedAt(t)).padStart(15, "0")}`;
}

/**
 * Converts a trade into the document body stored in the database:
 * drops the id (it is the document path) and stamps version and time.
 * @param {Trade} t
 * @param {Date} [now]
 * @returns {Record<string, unknown>}
 */
export function toDocument(t, now = new Date()) {
  /** @type {Partial<Trade>} */
  const body = { ...t };
  delete body.id;
  return { ...body, schemaVersion: SCHEMA_VERSION, updatedAt: now.toISOString() };
}
