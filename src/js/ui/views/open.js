/**
 * @file "En cours" view: items listed for sale, newest first unless sorted otherwise,
 * with an inline "mark as sold" form and, in its place, the item's FM sessions (ui/fm-panel.js).
 * Clicking a row (outside its buttons and these panels) opens the editor.
 *
 * View contract (shared by all views, see docs/ARCHITECTURE.md):
 *   mount(el)      called when the view becomes visible; binds events once
 *   update(state)  called on every state change while visible
 *
 * The values typed live in `sale` and `forge`, not only in the DOM, so a
 * re-render caused by a live update keeps what the player is typing.
 */

import { SLOW_SALE_DAYS } from "../../config.js";
import { daysBetween, formatShortDate, todayIso } from "../../domain/dates.js";
import { fmSessions } from "../../domain/fm.js";
import {
  evaluateKamas,
  formatCompact,
  formatKamas,
  formatPercent,
  isKamas,
  ratioPercent,
  signClass,
} from "../../domain/kamas.js";
import { fmCost } from "../../domain/stats.js";
import { normalize } from "../../domain/text.js";
import { dateOrder, isOpen, lotSize, profit, splitSale, withTax } from "../../domain/trade.js";
import { $, closest, esc, renderKeepingFocus, runAction, toast, UNDO_MS } from "../dom.js";
import { fmPanel, newFmDraft, readFmField, refreshFmPanel, sessionCost } from "../fm-panel.js";
import { TAX_HINT, taxFromChoice, taxOptions } from "../hdv-tax.js";
import { categoryPill } from "../pills.js";
import { nextSort, sortButton, sortRows } from "../sort.js";

/** @typedef {import("../../domain/trade.js").Trade} Trade */

/** Sort keys, as in the history; the header puts the first three over the item's name. @type {import("../sort.js").SortColumn<Trade>[]} */
const SORTS = [
  { key: "date", label: "Date", value: dateOrder, first: -1 },
  { key: "item", label: "Objet", value: (t) => normalize(t.item) },
  { key: "cat", label: "Type", value: (t) => t.cat },
  { key: "cost", label: "Investi", value: (t) => t.cost, numeric: true },
  { key: "expected", label: "Prévu", value: (t) => t.expected, numeric: true },
  { key: "profit", label: "Bénéfice", value: profit, numeric: true },
  { key: "pct", label: "Marge", value: (t) => ratioPercent(profit(t), t.cost), numeric: true },
];

/**
 * An amount of a row, short with the exact one on hover. Its label only shows when the
 * header is not above it (narrow windows); screen readers always get it.
 * @param {string} label
 * @param {number} n
 * @param {string} [cls]
 * @param {string} [after]  HTML under the amount
 */
const amount = (label, n, cls = "", after = "") =>
  `<div class="c"><small class="label">${label}</small><span class="num ${cls}" title="${esc(formatKamas(n))}">${formatCompact(n)}</span>${after}</div>`;

/**
 * @param {{actions: ReturnType<typeof import("../../actions.js").createActions>, openEditor: (t: Trade) => void, redo: (t: Trade) => void}} ctx
 * @returns {import("./view.js").View}
 */
export function createOpenView({ actions, openEditor, redo }) {
  /** @type {HTMLElement} */ let root;
  /** @type {import("../../state.js").AppState} */ let current;
  /** The open sale form: which trade, and what has been typed so far. */
  let sale =
    /** @type {{id: string, price: string, date: string, tax: import("../hdv-tax.js").Tax, qty: string}|null} */ (null);
  /** The FM session being typed. One panel is open at a time: this one or the sale form. */
  let forge = /** @type {import("../fm-panel.js").FmDraft|null} */ (null);
  /** Survives switching tabs. */
  let sort = { key: "date", dir: -1 };

  /** The profit of the sale being typed, after tax, as it would be recorded. @param {Trade} trade */
  function saleProfit(trade) {
    const price = evaluateKamas(sale?.price);
    const qty = Number(sale?.qty);
    if (!sale || !isKamas(price) || !Number.isInteger(qty) || qty < 1 || qty > lotSize(trade)) {
      return `<b class="num" id="s-profit">—</b>`;
    }
    const { sold } = splitSale(withTax(trade, sale.tax), qty, price, todayIso(), "");
    const p = profit(sold);
    return `<b class="num ${signClass(p)}" id="s-profit">${formatKamas(p)} (${formatPercent(ratioPercent(p, sold.cost))})</b>`;
  }

  function render() {
    const today = todayIso();
    const open = sortRows(current.trades.filter(isOpen), SORTS, sort, (a, b) =>
      dateOrder(b).localeCompare(dateOrder(a)),
    );
    if (sale && !open.some((t) => t.id === sale?.id)) sale = null; // sold or deleted meanwhile
    if (forge && !open.some((t) => t.id === forge?.id)) forge = null;
    if (!open.length) {
      root.innerHTML = `<div class="empty">Rien en vente pour l'instant.<br>Ajoute un craft ou un achat à gauche : il apparaîtra ici jusqu'à ce que tu le marques vendu.</div>`;
      return;
    }
    const buttons = (/** @type {typeof SORTS} */ columns) => columns.map((c) => sortButton(c, sort)).join("");
    const sortBar = `<div class="open-sort" role="group" aria-label="Trier"><div class="it">${buttons(SORTS.slice(0, 3))}</div>${SORTS.slice(
      3,
    )
      .map((c) => buttons([c]))
      .join("")}</div>`;
    root.innerHTML = `<div class="open">${sortBar}${open
      .map((t) => {
        const p = profit(t);
        const fm = fmCost(t);
        const days = daysBetween(t.date, today);
        const age =
          days >= SLOW_SALE_DAYS ? `<span class="pill slow">${days} j en vente</span>` : `<span>${days} j</span>`;
        return `<div class="open-row" data-id="${esc(t.id)}" tabindex="0">
        <div class="it"><b>${esc(t.item)}</b><small><span>${esc(formatShortDate(t.date))} ·</span>${categoryPill(t)}${
          lotSize(t) > 1 ? `<span class="lot" title="Lot de ${lotSize(t)}">×${lotSize(t)}</span>` : ""
        }${age}</small></div>
        ${amount("Investi", t.cost, "", fm ? `<small class="fm" title="${esc(formatKamas(fm))}">dont FM ${formatCompact(fm)}</small>` : "")}
        ${amount("Prévu", t.expected)}
        ${amount("Bénéfice", p, signClass(p))}
        <div class="c"><small class="label">Marge</small><span class="num ${signClass(p)}">${formatPercent(ratioPercent(p, t.cost))}</span></div>
        <div class="row-actions">
          <button class="btn small primary" data-act="sell">Vendu</button>
          <button class="btn small" data-act="fm" title="Sessions de FM" aria-expanded="${forge?.id === t.id}">FM</button>
          <button class="btn small" data-act="redo" title="Remplir le formulaire avec cette opération">Refaire</button>
        </div>
        ${
          sale?.id === t.id
            ? `<div class="sell">
          ${
            lotSize(t) > 1
              ? `<div class="field qty"><label for="s-qty">Quantité</label><span class="of"><input type="text" inputmode="numeric" id="s-qty" class="num" value="${esc(sale.qty)}"><span class="muted">/ ${lotSize(t)}</span></span></div>`
              : ""
          }
          <div class="field"><label for="s-price">Vendu à</label><input type="text" id="s-price" class="kamas" value="${esc(sale.price)}"></div>
          <div class="field"><label for="s-date">Le</label><input type="date" id="s-date" value="${esc(sale.date)}"></div>
          <div class="field"><label for="s-tax">Taxe HDV</label><select id="s-tax" title="${esc(TAX_HINT)}">${taxOptions(sale.tax)}</select></div>
          <div class="sell-foot">
            <div class="preview"><span>Bénéfice</span>${saleProfit(t)}</div>
            <button class="btn primary" data-act="sell-ok">Confirmer</button>
            <button class="btn" data-act="sell-cancel">Annuler</button>
          </div>
        </div>`
            : ""
        }${forge?.id === t.id ? fmPanel(t, forge) : ""}
      </div>`;
      })
      .join("")}</div>`;
  }

  /** @param {string} id @param {string} act */
  function focusButton(id, act) {
    /** @type {HTMLElement|null} */ ($(`[data-id="${CSS.escape(id)}"] [data-act="${act}"]`, root))?.focus();
  }

  /** Closes the FM sessions, back to the button that opened them. */
  function closeForge() {
    const id = forge?.id;
    forge = null;
    render();
    if (id) focusButton(id, "fm");
  }

  /** @param {MouseEvent} e */
  function onClick(e) {
    const sortBtn = closest(e, "[data-sort]");
    if (sortBtn) {
      const key = /** @type {string} */ (sortBtn.dataset.sort);
      sort = nextSort(sort, key, SORTS);
      render();
      /** @type {HTMLElement|null} */ ($(`[data-sort="${key}"]`, root))?.focus();
      return;
    }
    const button = /** @type {HTMLButtonElement|null} */ (closest(e, "[data-act]"));
    const row = closest(e, "[data-id]");
    if (!row) return;
    const trade = current.trades.find((t) => t.id === row.dataset.id);
    if (!trade) return;
    if (!button) {
      // A click on the row itself edits it; clicks inside the sale form stay there.
      if (!closest(e, ".sell, .forge")) openEditor(trade);
      return;
    }
    switch (button.dataset.act) {
      case "sell":
        forge = null;
        sale = {
          id: trade.id,
          price: formatKamas(trade.expected),
          date: todayIso(),
          tax: { hdvTax: trade.hdvTax, repriced: trade.repriced },
          qty: String(lotSize(trade)),
        };
        render();
        /** @type {HTMLInputElement|null} */ ($("#s-price", root))?.select();
        break;
      case "sell-cancel":
        sale = null;
        render();
        focusButton(trade.id, "sell");
        break;
      case "fm":
        if (forge?.id === trade.id) {
          closeForge();
          break;
        }
        sale = null;
        forge = newFmDraft(trade);
        render();
        $("#m-cost", root)?.focus();
        break;
      case "fm-close":
        closeForge();
        break;
      case "fm-add": {
        if (!forge) return;
        const session = { date: forge.date, amount: sessionCost(forge) };
        const inputs = { runes: $("#m-cost", root), fmSessions: $("#m-date", root) };
        runAction(
          button,
          async () => {
            const { runes } = await actions.addFmSession(trade.id, session);
            closeForge();
            toast(`${trade.item} : session ajoutée, FM ${formatKamas(runes)}`);
          },
          inputs,
        );
        break;
      }
      case "fm-remove": {
        const session = fmSessions(trade)[Number(button.dataset.session)];
        runAction(button, async () => {
          const taken = await actions.removeFmSession(trade.id, session);
          $("#m-cost", root)?.focus();
          toast(`Session du ${formatShortDate(session.date)} supprimée`, UNDO_MS, {
            label: "Annuler",
            onClick: () =>
              actions.restoreFmSession(trade.id, session, taken).then(
                () => toast("Session remise"),
                (error) => toast(error.message),
              ),
          });
        });
        break;
      }
      case "redo":
        redo(trade);
        break;
      case "sell-ok": {
        const price = evaluateKamas(sale?.price);
        const date = sale?.date || todayIso();
        const tax = sale?.tax ?? trade;
        const qty = Number(sale?.qty ?? lotSize(trade));
        const inputs = { soldPrice: $("#s-price", root), soldDate: $("#s-date", root), qty: $("#s-qty", root) };
        runAction(
          button,
          async () => {
            const sold = await actions.sell(trade, price, date, tax, qty);
            sale = null;
            render(); // the rest of a lot is still listed, under the same id: close its form
            const part = qty < lotSize(trade) ? ` (${qty} sur ${lotSize(trade)})` : "";
            toast(`${trade.item} vendu${part} : ${formatPercent(ratioPercent(profit(sold), sold.cost))}`, UNDO_MS, {
              label: "Annuler",
              onClick: () =>
                actions.undoSale(trade, sold).then(
                  () => toast(`${trade.item} remis en vente`),
                  (error) => toast(error.message),
                ),
            });
          },
          inputs,
        );
        break;
      }
    }
  }

  /** @param {Event} e */
  function onInput(e) {
    const target = /** @type {HTMLInputElement} */ (e.target);
    const forged = forge && current.trades.find((t) => t.id === forge?.id);
    if (forge && forged) {
      readFmField(forge, target);
      refreshFmPanel(root, forged, forge);
    }
    if (!sale) return;
    if (target.id === "s-qty") setQuantity(target.value);
    else if (target.id === "s-price") sale.price = target.value;
    else if (target.id === "s-date") sale.date = target.value;
    else if (target.id === "s-tax") sale.tax = taxFromChoice(target.value);
    const trade = current.trades.find((t) => t.id === sale?.id);
    const shown = $("#s-profit", root);
    if (trade && shown) shown.outerHTML = saleProfit(trade);
  }

  /**
   * Changes how many items of the lot are sold. While the price is still the one
   * suggested, it follows: the planned price of that many items.
   * @param {string} raw
   */
  function setQuantity(raw) {
    if (!sale) return;
    const trade = current.trades.find((t) => t.id === sale?.id);
    if (!trade) return;
    const suggested = (/** @type {string} */ qty) => {
      const n = Number(qty);
      if (!Number.isInteger(n) || n < 1 || n > lotSize(trade)) return null;
      return formatKamas(splitSale(trade, n, 0, todayIso(), "").sold.expected);
    };
    const wasSuggested = sale.price === suggested(sale.qty);
    sale.qty = raw;
    const next = suggested(raw);
    if (wasSuggested && next != null) {
      sale.price = next;
      const field = /** @type {HTMLInputElement|null} */ ($("#s-price", root));
      if (field) field.value = next;
    }
  }

  /** @param {KeyboardEvent} e */
  function onKeydown(e) {
    const target = /** @type {HTMLElement} */ (e.target);
    if (e.key === "Enter" && ["s-price", "s-qty"].includes(target.id)) {
      /** @type {HTMLElement|null} */ ($('[data-act="sell-ok"]', root))?.click();
    } else if (e.key === "Enter" && target.matches(".forge input.kamas")) {
      e.preventDefault(); // otherwise the same Enter presses the FM button, focused once it is added
      /** @type {HTMLElement|null} */ ($('[data-act="fm-add"]', root))?.click();
    } else if (e.key === "Enter" && target.matches(".open-row")) {
      e.preventDefault(); // otherwise the same Enter submits the editor that just opened
      target.click();
    }
  }

  /** The calculator folded or unfolded: kept for the next render. @param {Event} e */
  function onToggle(e) {
    if (forge) forge.calcOpen = /** @type {HTMLDetailsElement} */ (e.target).open;
  }

  return {
    mount(el) {
      root = el;
      sale = null;
      forge = null;
      root.addEventListener("click", onClick);
      root.addEventListener("input", onInput);
      root.addEventListener("keydown", onKeydown);
      root.addEventListener("toggle", onToggle, true); // it does not bubble
    },
    unmount() {
      root.removeEventListener("click", onClick);
      root.removeEventListener("input", onInput);
      root.removeEventListener("keydown", onKeydown);
      root.removeEventListener("toggle", onToggle, true);
    },
    update(state) {
      current = state;
      renderKeepingFocus(root, render);
    },
  };
}
