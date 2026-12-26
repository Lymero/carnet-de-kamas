/**
 * @file Every change the user can make goes through here.
 *
 * Actions validate input, write through the store, and let the store's
 * snapshot update the state (single source of truth: the database).
 * They throw `ActionError` with a French, user-facing message on failure,
 * so the UI only has to display `error.message`.
 */

import { describeStoreError } from "./data/store.js";
import { isIsoDate } from "./domain/dates.js";
import { fmSessions, withFmSessions } from "./domain/fm.js";
import { isKamas } from "./domain/kamas.js";
import { lotSize, newTradeId, salePrice, splitSale, tradeProblems, withTax } from "./domain/trade.js";

/** @typedef {import("./domain/trade.js").Trade} Trade */
/** @typedef {Omit<Trade, "id">} TradeDraft */

/** Error whose message can be shown to the user as is. */
export class ActionError extends Error {
  /**
   * @param {string} message
   * @param {unknown} [cause]
   * @param {(keyof Trade)[]} [fields]  the trade fields refused, so the UI can point at them
   */
  constructor(message, cause, fields = []) {
    super(message);
    this.name = "ActionError";
    this.cause = cause;
    this.fields = fields;
  }
}

/** Throws the first problem's message, naming every field refused. @param {Partial<Trade>[]} trades */
function check(...trades) {
  const problems = trades.flatMap(tradeProblems);
  if (!problems.length) return;
  throw new ActionError(problems[0].message, undefined, [...new Set(problems.map((p) => p.field))]);
}

/** Fields that tell whether a trade was changed since a sale (see `undoSale`). */
const SALE_FIELDS = /** @type {const} */ ([
  "item",
  "date",
  "cat",
  "cost",
  "expected",
  "sold",
  "soldPrice",
  "soldDate",
  "qty",
]);

/**
 * @param {{store: import("./data/store.js").TradeStore, state: import("./state.js").State}} deps
 */
export function createActions({ store, state }) {
  /** Runs a storage operation; its failure becomes an `ActionError`. @param {() => Promise<void>} operation */
  async function stored(operation) {
    try {
      await operation();
    } catch (error) {
      throw new ActionError(describeStoreError(error), error);
    }
  }

  /** Validates then saves. @param {Trade} trade */
  async function persist(trade) {
    check(trade);
    await stored(() => store.save(trade));
    return trade;
  }

  /**
   * Merges new unit prices into the remembered list, writing only the prices that
   * changed. Shown at once; the store merges them, so prices not loaded yet are kept.
   * @param {Record<string, number|null>} changes  ingredient id → unit price; others are skipped
   */
  async function rememberPrices(changes) {
    const current = state.get().prices;
    /** @type {Record<string, number>} */
    const updates = {};
    for (const [id, price] of Object.entries(changes)) if (isKamas(price) && current[id] !== price) updates[id] = price;
    if (!Object.keys(updates).length) return;
    state.set({ prices: { ...current, ...updates } });
    try {
      await store.savePrices(updates);
    } catch (error) {
      throw new ActionError(`Prix non mémorisés : ${describeStoreError(error)}`, error);
    }
  }

  /**
   * Records a new trade. Unit prices typed in the recipe helper are remembered;
   * that part is a convenience, so its failure never undoes the trade.
   * @param {TradeDraft} draft
   * @param {Record<string, number|null>} [unitPrices]  null: no price (an emptied field)
   * @returns {Promise<{trade: Trade, warning: string|null}>}
   */
  async function addTrade(draft, unitPrices = {}) {
    const trade = await persist({ ...draft, item: String(draft.item ?? "").trim(), id: newTradeId() });
    try {
      await rememberPrices(unitPrices);
      return { trade, warning: null };
    } catch (error) {
      return { trade, warning: /** @type {Error} */ (error).message };
    }
  }

  /** @param {string} id */
  const removeTrade = (id) => stored(() => store.remove(id));

  /**
   * Saves imported rows in one write, so that a failure leaves none of them saved.
   * @param {TradeDraft[]} drafts
   * @returns {Promise<number>} number saved
   */
  async function importDrafts(drafts) {
    // Ids a millisecond apart: distinct, and in the order of the rows (see `addedAt`).
    const now = Date.now();
    const trades = drafts.map((draft, i) => ({ ...draft, id: newTradeId(now + i) }));
    check(...trades);
    await stored(() => store.saveAll(trades));
    return trades.length;
  }

  /**
   * Marks an open trade as sold, optionally with another tax (updating a price at the HDV is taxed too).
   * Selling part of a lot splits it: the sold items become a sold trade of their own, and
   * the trade keeps the rest, for sale, with its cost reduced in proportion.
   * @param {Trade} trade
   * @param {number} price    price received for the items sold
   * @param {string} dateIso
   * @param {Pick<Trade, "hdvTax"|"repriced">} [tax] the trade's own by default
   * @param {number} [quantity] items sold; the whole lot by default
   * @returns {Promise<Trade>} the sold trade
   */
  async function sell(trade, price, dateIso, tax = trade, quantity = lotSize(trade)) {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > lotSize(trade)) {
      throw new ActionError(`Quantité vendue invalide : de 1 à ${lotSize(trade)}.`, undefined, ["qty"]);
    }
    const { sold, rest } = splitSale(withTax(trade, tax), quantity, price, dateIso, newTradeId());
    if (!rest) return persist(sold);
    // Check both halves before writing either, so a refused sale changes nothing.
    check(sold, rest);
    // The sold part first: if the second write fails, it is taken back, so the lot is
    // never counted twice. The rest keeps the original tax, as it is not sold yet.
    await persist(sold);
    try {
      await persist(withTax(rest, trade));
    } catch (error) {
      await store.remove(sold.id).catch(() => {});
      throw error;
    }
    return sold;
  }

  /**
   * Takes back a sale just recorded with `sell`: the trade is for sale again as it was, whole
   * lot included. Refused when the trade was changed since, so that no later edit is lost.
   * @param {Trade} trade  as it was before the sale
   * @param {Trade} sold   what `sell` returned
   */
  async function undoSale(trade, sold) {
    const find = (/** @type {string} */ id) => state.get().trades.find((t) => t.id === id);
    const same = (/** @type {Trade|undefined} */ now, /** @type {Trade} */ then) =>
      now !== undefined && SALE_FIELDS.every((field) => now[field] === then[field]);
    const split = sold.id !== trade.id;
    const rest = split
      ? splitSale(trade, lotSize(sold), salePrice(sold), sold.soldDate ?? trade.date, sold.id).rest
      : null;
    if (!same(find(sold.id), sold) || (rest && !same(find(rest.id), rest))) {
      throw new ActionError("Cette vente a changé depuis : corrige-la dans l'Historique.");
    }
    await persist(trade);
    if (!rest) return;
    try {
      await removeTrade(sold.id);
    } catch (error) {
      // Back to the split lot, so the items sold are never counted twice.
      await store.save(rest).catch(() => {});
      throw error;
    }
  }

  /** The trade as it is now, so a change made since it was shown is not lost. @param {string} id */
  function currentTrade(id) {
    const trade = state.get().trades.find((t) => t.id === id);
    if (!trade) throw new ActionError("Cette opération n'existe plus.");
    return trade;
  }

  /**
   * Adds an FM session to a recorded trade: its FM cost and its investment grow by as much.
   * A refused cost is reported on `runes`, a refused date on `fmSessions`.
   * @param {string} id
   * @param {import("./domain/fm.js").FmSession} session
   * @returns {Promise<Trade>} the trade with the session
   */
  async function addFmSession(id, { date, amount }) {
    if (!isKamas(amount) || amount === 0) {
      throw new ActionError("Coût de la session illisible : écris par ex. 350k.", undefined, ["runes"]);
    }
    if (!isIsoDate(date)) throw new ActionError("Date de la session invalide.", undefined, ["fmSessions"]);
    const trade = currentTrade(id);
    return persist(withFmSessions(trade, [...fmSessions(trade), { date, amount }]));
  }

  /**
   * Removes an FM session from a trade, taking its cost out of the investment.
   * @param {string} id
   * @param {import("./domain/fm.js").FmSession} session  one of `fmSessions(trade)`
   * @returns {Promise<number>} what it took out of the investment, for `restoreFmSession`: less than
   *   the session's cost when the investment was edited to less than its FM
   */
  async function removeFmSession(id, { date, amount }) {
    const trade = currentTrade(id);
    const sessions = fmSessions(trade);
    const index = sessions.findIndex((s) => s.date === date && s.amount === amount);
    if (index < 0) throw new ActionError("Cette session n'existe plus.");
    const { cost } = await persist(
      withFmSessions(
        trade,
        sessions.filter((_, i) => i !== index),
      ),
    );
    return trade.cost - cost;
  }

  /**
   * Puts back an FM session just removed (undo).
   * @param {string} id
   * @param {import("./domain/fm.js").FmSession} session
   * @param {number} taken  what `removeFmSession` returned
   * @returns {Promise<Trade>} the trade with the session
   */
  async function restoreFmSession(id, session, taken) {
    const trade = currentTrade(id);
    return persist({ ...withFmSessions(trade, [...fmSessions(trade), session]), cost: trade.cost + taken });
  }

  return {
    addTrade,
    /** Replaces a trade after editing. @param {Trade} trade */
    updateTrade: (trade) => persist(trade),
    /** Puts back a deleted trade as it was (undo). @param {Trade} trade */
    restoreTrade: (trade) => persist(trade),
    sell,
    undoSale,
    addFmSession,
    removeFmSession,
    restoreFmSession,
    removeTrade,
    importDrafts,
    rememberPrices,
  };
}
