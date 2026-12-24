/**
 * @file The FM sessions of an "En cours" item, opened under its row: those recorded, and a form
 * for a new one, with its cost typed or worked out from the kamas and runes held before and after.
 *
 * What is typed lives in a draft owned by the view, not only in the DOM, so a re-render caused by
 * a live update keeps it. `fmPanel` draws the whole panel; `refreshFmPanel` updates what follows
 * from the amounts while they are typed.
 */

import { formatShortDate, todayIso } from "../domain/dates.js";
import { balanceSpent, fmSessions, withFmSessions } from "../domain/fm.js";
import { evaluateKamas, formatKamas, formatPercent, isKamas, ratioPercent, signClass } from "../domain/kamas.js";
import { profit } from "../domain/trade.js";
import { $, clearInvalid, esc } from "./dom.js";

/** @typedef {import("../domain/trade.js").Trade} Trade */
/** @typedef {"kb"|"rb"|"ka"|"ra"} BalanceKey */

/**
 * The session being typed, as written in the fields.
 * @typedef {Object} FmDraft
 * @property {string} id    the trade it is for
 * @property {string} date
 * @property {string} cost  the cost typed; the balance, once it gives one, counts instead
 * @property {Partial<Record<BalanceKey, string>>} balance
 * @property {boolean} calcOpen  the before / after calculator is unfolded
 */

/** @param {Trade} trade @returns {FmDraft} */
export const newFmDraft = (trade) => ({ id: trade.id, date: todayIso(), cost: "", balance: {}, calcOpen: true });

/** What the balance gives; unreadable amounts count as not typed yet. @param {FmDraft} draft */
function spent(draft) {
  /** @type {import("../domain/fm.js").FmBalance} */
  const balance = {};
  for (const [key, text] of Object.entries(draft.balance)) {
    const value = evaluateKamas(text);
    if (isKamas(value)) balance[/** @type {BalanceKey} */ (key)] = value;
  }
  return balanceSpent(balance);
}

/** The cost worked out from the balance; null while it gives none, or "after" is higher. @param {FmDraft} draft */
function balanceCost(draft) {
  const used = spent(draft);
  return used != null && used >= 0 ? used : null;
}

/** The cost of the session; NaN while there is none. @param {FmDraft} draft @returns {number} */
export const sessionCost = (draft) => balanceCost(draft) ?? evaluateKamas(draft.cost);

/** What the cost field shows. @param {FmDraft} draft */
function costShown(draft) {
  const cost = balanceCost(draft);
  return cost != null ? formatKamas(cost) : draft.cost;
}

/** Whether the "after is higher" warning shows. @param {FmDraft} draft */
const afterIsHigher = (draft) => (spent(draft) ?? 0) < 0;

/**
 * The item's FM and planned profit with the session typed, or as they are before one is.
 * @param {Trade} trade
 * @param {FmDraft} draft
 * @returns {string} HTML
 */
function totals(trade, draft) {
  const amount = costShown(draft).trim() ? sessionCost(draft) : 0;
  if (!isKamas(amount)) {
    return `<span>FM <b class="num">—</b></span><span>Bénéfice prévu <b class="num">—</b></span>`;
  }
  const planned = withFmSessions(trade, [...fmSessions(trade), { date: draft.date, amount }]);
  const p = profit(planned);
  return `<span>FM <b class="num">${formatKamas(planned.runes)}</b></span><span>Bénéfice prévu <b class="num ${signClass(p)}">${formatKamas(p)} (${formatPercent(ratioPercent(p, planned.cost))})</b></span>`;
}

/**
 * @param {Trade} trade
 * @param {FmDraft} draft
 * @returns {string} HTML
 */
export function fmPanel(trade, draft) {
  const sessions = fmSessions(trade);
  const list = sessions
    .map(({ date, amount }, i) => {
      const day = esc(formatShortDate(date));
      return `<li><span>${day}</span><b class="num">${formatKamas(amount)}</b><button type="button" class="icon-btn" data-act="fm-remove" data-session="${i}" title="Supprimer cette session" aria-label="Supprimer la session du ${day}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`;
    })
    .join("");
  const cell = (/** @type {BalanceKey} */ key, /** @type {string} */ label) =>
    `<td class="r"><input type="text" class="kamas" id="m-${key}" data-bal="${key}" value="${esc(draft.balance[key] ?? "")}" placeholder="0" aria-label="${label}"></td>`;
  return `<div class="forge">
    <div>
      <h3>Sessions de FM</h3>
      ${list ? `<ul>${list}</ul>` : `<p class="hint">Aucune pour l'instant.</p>`}
    </div>
    <div>
      <h3>Nouvelle session <small class="neg" id="m-warn"${afterIsHigher(draft) ? "" : " hidden"}>Après &gt; Avant</small></h3>
      <div class="sum-line">
        <div class="day"><input type="date" id="m-date" value="${esc(draft.date)}" aria-label="Date de la session"></div>
        <input type="text" id="m-cost" class="kamas" value="${esc(costShown(draft))}" placeholder="350k" aria-label="Coût de la session"${balanceCost(draft) != null ? " readonly" : ""}>
        <details class="fold"${draft.calcOpen ? " open" : ""}>
          <summary title="Calcul avant / après" aria-label="Calcul avant / après">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/></svg>
          </summary>
          <table class="bal">
            <thead><tr><td></td><th>Kamas</th><th>Runes</th></tr></thead>
            <tbody>
              <tr><td>Avant</td>${cell("kb", "Kamas avant la session")}${cell("rb", "Valeur des runes avant la session")}</tr>
              <tr><td>Après</td>${cell("ka", "Kamas après la session")}${cell("ra", "Valeur des runes après la session")}</tr>
            </tbody>
          </table>
        </details>
      </div>
    </div>
    <div class="sell-foot">
      <div class="preview" id="m-totals">${totals(trade, draft)}</div>
      <button type="button" class="btn primary" data-act="fm-add">Ajouter la session</button>
      <button type="button" class="btn" data-act="fm-close">Fermer</button>
    </div>
  </div>`;
}

/**
 * Keeps what was just typed in the draft.
 * @param {FmDraft} draft
 * @param {HTMLInputElement} field
 */
export function readFmField(draft, field) {
  if (field.id === "m-date") draft.date = field.value;
  else if (field.id === "m-cost") draft.cost = field.value;
  else if (field.dataset.bal) draft.balance[/** @type {BalanceKey} */ (field.dataset.bal)] = field.value;
}

/**
 * Updates the cost worked out, the warning and the totals, leaving the fields being typed alone.
 * @param {HTMLElement} root
 * @param {Trade} trade
 * @param {FmDraft} draft
 */
export function refreshFmPanel(root, trade, draft) {
  const cost = /** @type {HTMLInputElement|null} */ ($("#m-cost", root));
  if (!cost) return;
  const computed = balanceCost(draft) != null;
  // The cost typed comes back once the balance no longer gives one.
  if (computed || cost.readOnly) cost.value = costShown(draft);
  cost.readOnly = computed;
  if (computed) clearInvalid(cost); // the balance can make a refused cost right
  $("#m-warn", root).hidden = !afterIsHigher(draft);
  $("#m-totals", root).innerHTML = totals(trade, draft);
}
