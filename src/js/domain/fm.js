/**
 * @file Forgemagie (FM) spend: the sessions an item was forged in, and what a session cost.
 * Pure functions only.
 *
 * A trade's `runes` is its whole FM cost and is part of its `cost`. `fmSessions` tells how it was
 * spent, one entry per sitting; it is only there once a session was added to a recorded trade.
 */

import { isIsoDate } from "./dates.js";
import { isKamas } from "./kamas.js";

/** @typedef {import("./trade.js").Trade} Trade */
/** @typedef {{date: string, amount: number}} FmSession  one sitting: its day, and the kamas spent */

/**
 * Kamas and value of the runes held before (kb, rb) and after (ka, ra) forging.
 * @typedef {Partial<Record<"kb"|"rb"|"ka"|"ra", number>>} FmBalance
 */

/**
 * Kamas spent on forgemagie, read from the balance: (kamas + runes before) − (kamas + runes after).
 * @param {FmBalance} balance
 * @returns {number|null} null while a side is empty; negative when "after" is higher
 */
export function balanceSpent({ kb, rb, ka, ra }) {
  if ((kb == null && rb == null) || (ka == null && ra == null)) return null;
  return (kb ?? 0) + (rb ?? 0) - (ka ?? 0) - (ra ?? 0);
}

/**
 * The FM cost a balance gives; null while it gives none, or when "after" is higher.
 * @param {FmBalance} balance
 */
export function balanceCost(balance) {
  const spent = balanceSpent(balance);
  return spent != null && spent >= 0 ? spent : null;
}

/** @param {FmSession[]} sessions @returns {number} */
const totalOf = (sessions) => sessions.reduce((sum, s) => sum + s.amount, 0);

/**
 * The FM sessions of a trade, oldest first. FM recorded without sessions (typed in the entry
 * form, or before sessions existed) counts as one, on the trade's date.
 * @param {Pick<Trade, "date"|"runes"|"fmSessions">} t
 * @returns {FmSession[]}
 */
export function fmSessions(t) {
  return t.fmSessions ?? (t.runes ? [{ date: t.date, amount: t.runes }] : []);
}

/**
 * Returns a copy of the trade with these FM sessions: its FM cost is their sum, and its
 * investment changes by as much. An investment edited since to less than its FM stops at 0.
 * @param {Trade} t
 * @param {FmSession[]} sessions
 * @returns {Trade}
 */
export function withFmSessions(t, sessions) {
  const runes = totalOf(sessions);
  /** @type {Trade} */
  const copy = { ...t, cost: Math.max(0, t.cost - (t.runes ?? 0) + runes) };
  if (sessions.length) {
    copy.runes = runes;
    copy.fmSessions = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  } else {
    delete copy.runes;
    delete copy.fmSessions;
  }
  return copy;
}

/**
 * Reads stored sessions. They must be well formed and add up to the FM cost: otherwise they are
 * dropped as a whole, since `runes`, which the investment includes, is the amount to trust.
 * @param {unknown} raw
 * @param {unknown} runes
 * @returns {FmSession[]|null}
 */
export function normalizeFmSessions(raw, runes) {
  if (!Array.isArray(raw) || !raw.length) return null;
  if (!raw.every((s) => s && isIsoDate(s.date) && isKamas(s.amount))) return null;
  const sessions = raw.map(({ date, amount }) => ({ date, amount }));
  return totalOf(sessions) === runes ? sessions : null;
}

/**
 * Shares sessions between the two parts of a lot. Each part's sessions add up to its share of
 * the whole FM cost: rounding is done on the running total, not on each session.
 * @param {FmSession[]} sessions
 * @param {(amount: number) => number} share  the first part's share of an amount, rounded
 * @returns {[FmSession[], FmSession[]]}
 */
export function splitFmSessions(sessions, share) {
  let sum = 0;
  const first = sessions.map(({ date, amount }) => {
    const before = share(sum);
    sum += amount;
    return { date, amount: share(sum) - before };
  });
  return [first, sessions.map(({ date, amount }, i) => ({ date, amount: amount - first[i].amount }))];
}
