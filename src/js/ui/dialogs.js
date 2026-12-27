/**
 * @file Modal dialogs: edit a trade, import rows from a spreadsheet, copy an export by hand.
 * All use the single native <dialog id="dlg"> in index.html, whose content is a
 * <form class="dlg"> (so Enter submits) and whose title is the element with id "dlg-title".
 */

import { CATEGORY, CATEGORY_LABEL } from "../config.js";
import { formatShortDate, todayIso } from "../domain/dates.js";
import { fmSessions } from "../domain/fm.js";
import { evaluateKamas, formatCompact, formatKamas } from "../domain/kamas.js";
import { parseSheetPaste, withoutDuplicates } from "../domain/sheet-io.js";
import { plural } from "../domain/text.js";
import { isCraft, lotSize, withTax } from "../domain/trade.js";
import { closeOnClickOutside } from "./dismiss.js";
import { $, clearInvalid, esc, need, runAction, toast, UNDO_MS } from "./dom.js";
import { TAX_HINT, taxFromChoice, taxOptions } from "./hdv-tax.js";

/** @typedef {import("../domain/trade.js").Trade} Trade */

/**
 * @param {HTMLDialogElement} dialog
 * @param {{state: import("../state.js").State, actions: ReturnType<typeof import("../actions.js").createActions>}} ctx
 */
export function createDialogs(dialog, { state, actions }) {
  const body = /** @type {HTMLFormElement} */ ($(".dlg", dialog));
  /** @param {string} selector */
  const input = (selector) => /** @type {HTMLInputElement} */ ($(selector, body));
  // A click outside closes whatever the dialog shows, as its cancel button and Escape do.
  closeOnClickOutside(
    () => (dialog.open ? [dialog] : []),
    () => dialog.close(),
  );

  /**
   * Replaces the dialog content and opens it.
   * @param {string} html  must contain the title element with id "dlg-title"
   * @param {() => void} [onSubmit]  Enter in a field, or the submit button
   */
  function show(html, onSubmit = () => {}) {
    body.innerHTML = html;
    body.onsubmit = (e) => {
      e.preventDefault();
      onSubmit();
    };
    if (!dialog.open) dialog.showModal();
  }

  /**
   * What the craft was made of and what each ingredient cost, then its FM.
   * @param {NonNullable<Trade["recipe"]>} recipe
   * @param {number|undefined} runes
   * @param {string} forged  the FM sessions, as HTML; empty when there is only one
   * @returns {string} HTML
   */
  function recipeTable(recipe, runes, forged) {
    const { catalog } = state.get();
    const rows = recipe.map(
      ([id, qty, price]) =>
        `<tr><td class="q num">${esc(qty)}×</td><td>${esc(catalog.ingredientName(id))}</td><td class="u num">${formatKamas(price)}</td><td class="num">${formatKamas(price == null ? null : qty * price)}</td></tr>`,
    );
    const fm = runes
      ? `<tfoot><tr><td></td><td colspan="2">FM${forged && `<small>${forged}</small>`}</td><td class="num">${formatKamas(runes)}</td></tr></tfoot>`
      : "";
    return `<table class="recipe">
        <caption>Recette enregistrée</caption>
        <thead><tr><th scope="col">Qté</th><th scope="col">Ingrédient</th><th scope="col">Prix à l'unité</th><th scope="col">Total</th></tr></thead>
        <tbody>${rows.join("")}</tbody>
        ${fm}
      </table>`;
  }

  /** @param {Trade} trade */
  function openEditor(trade) {
    const sessions = fmSessions(trade);
    const forged =
      sessions.length > 1
        ? sessions.map((s) => `${formatCompact(s.amount)} le ${esc(formatShortDate(s.date))}`).join(", ")
        : "";
    const recipe =
      isCraft(trade) && trade.recipe?.length
        ? recipeTable(trade.recipe, trade.runes, forged)
        : trade.runes
          ? `<div class="hint">dont FM ${formatCompact(trade.runes)}${forged && ` (${forged})`}</div>`
          : "";
    show(
      `
      <h2 id="dlg-title">${esc(trade.item)}</h2>
      <div class="field"><label for="e-item">Objet</label><input type="text" id="e-item" value="${esc(trade.item)}"></div>
      <div class="row2">
        <div class="field"><label for="e-date">Date</label><input type="date" id="e-date" value="${esc(trade.date)}"></div>
        <div class="field"><label for="e-cat">Type</label><select id="e-cat">
          <option value="${CATEGORY.CRAFT}">${CATEGORY_LABEL.craft}</option>
          <option value="${CATEGORY.RESALE}" ${trade.cat === CATEGORY.RESALE ? "selected" : ""}>${CATEGORY_LABEL.resale}</option>
        </select></div>
      </div>
      <div class="row2">
        <div class="field"><label for="e-cost">Investissement</label><input type="text" id="e-cost" class="kamas" value="${formatKamas(trade.cost)}"></div>
        <div class="field"><label for="e-exp">Vente prévue</label><input type="text" id="e-exp" class="kamas" value="${formatKamas(trade.expected)}"></div>
      </div>
      <div class="row2">
        <div class="field"><label for="e-qty">Quantité</label><input type="text" inputmode="numeric" id="e-qty" class="num" value="${lotSize(trade)}"></div>
        <div class="field"><label for="e-tax">Taxe HDV</label><select id="e-tax" title="${esc(TAX_HINT)}">${taxOptions(trade)}</select></div>
      </div>
      <label class="check" for="e-sold"><input type="checkbox" id="e-sold" ${trade.sold ? "checked" : ""}> Vendu</label>
      <div class="row2">
        <div class="field"><label for="e-sp">Vendu à</label><input type="text" id="e-sp" class="kamas" value="${trade.sold ? formatKamas(trade.soldPrice) : ""}" placeholder="${formatKamas(trade.expected)}"></div>
        <div class="field"><label for="e-sd">Le</label><input type="date" id="e-sd" value="${esc(trade.soldDate ?? "")}"></div>
      </div>
      ${recipe}
      <div class="actions">
        <button type="button" class="btn danger left" id="e-del">Supprimer</button>
        <button type="button" class="btn" id="e-cancel">Annuler</button>
        <button type="submit" class="btn primary" id="e-save">Enregistrer</button>
      </div>`,
      () => save(),
    );

    need("#e-cancel", body).onclick = () => dialog.close();

    // Ticking "Vendu" fills in the usual answers: the planned price, today. Unticking it empties
    // them, as they would not be saved; ticking it again brings back what was there.
    const [soldBox, salePrice, saleDate] = [input("#e-sold"), input("#e-sp"), input("#e-sd")];
    /** @type {{price: string, date: string}|null} */
    let emptied = null;
    const fillSale = () => {
      salePrice.value ||= emptied ? emptied.price : input("#e-exp").value;
      saleDate.value ||= emptied ? emptied.date : todayIso();
    };
    soldBox.onchange = () => {
      if (soldBox.checked) return fillSale();
      emptied = { price: salePrice.value, date: saleDate.value };
      salePrice.value = saleDate.value = "";
      [salePrice, saleDate].forEach(clearInvalid);
    };
    // A sale price or date typed means it is sold: without the tick, it would be dropped on saving.
    for (const field of [salePrice, saleDate]) {
      field.oninput = () => {
        if (!field.value.trim() || soldBox.checked) return;
        soldBox.checked = true;
        fillSale();
      };
    }

    const del = /** @type {HTMLButtonElement} */ ($("#e-del", body));
    // Deleting takes one click; the toast offers to undo it for a while instead of asking first.
    del.onclick = () => {
      runAction(del, async () => {
        await actions.removeTrade(trade.id);
        dialog.close();
        toast(`${trade.item} supprimé`, UNDO_MS, {
          label: "Annuler",
          onClick: () =>
            actions.restoreTrade(trade).then(
              () => toast(`${trade.item} remis`),
              (error) => toast(error.message),
            ),
        });
      });
    };

    function save() {
      const inputs = {
        item: input("#e-item"),
        date: input("#e-date"),
        cost: input("#e-cost"),
        expected: input("#e-exp"),
        qty: input("#e-qty"),
        soldPrice: input("#e-sp"),
        soldDate: input("#e-sd"),
      };
      runAction(
        /** @type {HTMLButtonElement} */ ($("#e-save", body)),
        async () => {
          const sold = input("#e-sold").checked;
          const expected = evaluateKamas(input("#e-exp").value);
          const typedSale = input("#e-sp").value.trim();
          const typedQty = input("#e-qty").value.trim();
          const qty = typedQty ? Number(typedQty) : 1;
          /** @type {Trade} */
          const edited = {
            ...withTax(trade, taxFromChoice(input("#e-tax").value)),
            item: input("#e-item").value.trim(),
            date: input("#e-date").value,
            cat: input("#e-cat").value === CATEGORY.RESALE ? CATEGORY.RESALE : CATEGORY.CRAFT,
            cost: evaluateKamas(input("#e-cost").value),
            expected,
            sold,
            // An unreadable price is an error (NaN fails validation), never silently replaced.
            soldPrice: sold ? (typedSale ? evaluateKamas(typedSale) : expected) : null,
            // An empty sale date is allowed: it means "unknown", as for imported rows.
            soldDate: sold ? input("#e-sd").value || null : null,
            qty,
          };
          // One is the default, stored only when it corrects a larger lot: "Refaire" would
          // otherwise count the crafts from the recipe recorded.
          if (qty === 1 && trade.qty == null) delete edited.qty;
          await actions.updateTrade(edited);
          dialog.close();
        },
        inputs,
      );
    }
  }

  function openImport() {
    show(`
      <h2 id="dlg-title">Importer depuis ton tableau</h2>
      <p class="hint">Dans Google Sheets ou Excel, sélectionne tes lignes (en-tête compris si tu veux), copie-les, puis colle-les ici.
      Colonnes attendues : Date, Item, Catégorie, Investissement, Vente potentielle, Vendu ? et, si tu les as, Prix de vente et Date de vente.
      Une ligne n'est comptée vendue que si « Vendu ? » est coché. Les lignes déjà présentes (même date et même investissement) sont ignorées.</p>
      <textarea id="i-text" aria-label="Lignes collées" placeholder="2026-08-20&#9;Cape d'Ogivol&#9;Craft&#9;3,368,480.00&#9;4,350,000.00&#9;…&#9;TRUE"></textarea>
      <div class="hint" id="i-sum" aria-live="polite">Colle tes lignes pour voir l'aperçu.</div>
      <div class="actions"><button type="button" class="btn" id="i-cancel">Annuler</button><button type="button" class="btn primary" id="i-go" disabled>Importer</button></div>`);

    const go = /** @type {HTMLButtonElement} */ ($("#i-go", body));
    const summary = /** @type {HTMLElement} */ ($("#i-sum", body));
    /** @type {Omit<Trade, "id">[]} */
    let fresh = [];

    const pasted = /** @type {HTMLTextAreaElement} */ ($("#i-text", body));
    const preview = () => {
      const { rows, invalid } = parseSheetPaste(pasted.value);
      const result = withoutDuplicates(rows, state.get().trades);
      fresh = result.fresh;
      const soldCount = fresh.filter((r) => r.sold).length;
      summary.textContent = [
        plural(fresh.length, "nouvelle ligne", "nouvelles lignes") +
          (fresh.length ? ` (dont ${plural(soldCount, "vendue")})` : ""),
        result.duplicates ? plural(result.duplicates, "déjà présente", "déjà présentes") : "",
        invalid ? plural(invalid, "illisible ignorée", "illisibles ignorées") : "",
      ]
        .filter(Boolean)
        .join(" · ");
      go.disabled = !fresh.length;
    };
    need("#i-cancel", body).onclick = () => dialog.close();
    pasted.oninput = preview;
    go.onclick = async () => {
      preview(); // the list may have changed since: a row is never imported twice
      if (!fresh.length) return;
      go.disabled = true;
      go.textContent = "Importation…";
      try {
        const n = await actions.importDrafts(fresh);
        dialog.close();
        toast(plural(n, "opération importée", "opérations importées"));
      } catch (error) {
        summary.textContent = /** @type {Error} */ (error).message;
        go.textContent = "Réessayer";
        go.disabled = false;
      }
    };
  }

  /**
   * Shows text to copy by hand, for when the browser refuses clipboard access.
   * @param {string} text
   */
  function openCopy(text) {
    show(`
      <h2 id="dlg-title">Copier le tableau</h2>
      <p class="hint">Le navigateur a refusé la copie automatique. Le texte ci-dessous est sélectionné :
      copie-le (Ctrl+C, ou ⌘C sur Mac), puis colle-le dans ton tableur.</p>
      <textarea id="x-text" readonly aria-label="Lignes à copier"></textarea>
      <div class="actions"><button type="button" class="btn" id="x-close">Fermer</button></div>`);
    const area = /** @type {HTMLTextAreaElement} */ ($("#x-text", body));
    area.value = text;
    area.select();
    need("#x-close", body).onclick = () => dialog.close();
  }

  return { openEditor, openImport, openCopy };
}
