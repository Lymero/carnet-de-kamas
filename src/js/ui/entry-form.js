/**
 * @file "Nouvelle opération" form: item autocomplete, type toggle (crafted or bought),
 * recipe and FM cost helpers, and profit preview.
 *
 * What is being typed, and every amount that follows from it, is in an `EntryDraft`
 * (domain/entry-draft.js). The form passes on what the player types and shows the draft. It
 * reads app state for history and remembered prices, and submits through `actions.addTrade`.
 */

import { ActionError } from "../actions.js";
import { CATEGORY } from "../config.js";
import { formatShortDate, todayIso } from "../domain/dates.js";
import { EntryDraft } from "../domain/entry-draft.js";
import { balanceCost, balanceSpent } from "../domain/fm.js";
import { evaluateKamas, formatKamas, formatPercent, isKamas, ratioPercent, signClass } from "../domain/kamas.js";
import { itemHistory } from "../domain/stats.js";
import { normalize, plural } from "../domain/text.js";
import { attachAutocomplete } from "./autocomplete.js";
import { closeOnClickOutside } from "./dismiss.js";
import {
  loadTaxPreference,
  newTradeTaxChoice,
  newTradeTaxOptions,
  saveTaxPreference,
  taxFromChoice,
} from "./hdv-tax.js";
import { $, $$, clearInvalid, closest, esc, need, runAction, toast } from "./dom.js";

/** @typedef {import("../domain/trade.js").Trade} Trade */

/**
 * @typedef {Object} RecipeHook  Lets the screenshot reader (ui/purchase-import.js) fill the recipe.
 * @property {() => {id: number, ingredients: {id: number, name: string}[]}|null} current
 *   the recipe shown; null when none is.
 *   The form fires "recipechange" each time it redraws the recipe box.
 * @property {(prices: Record<string, number>) => void} setUnitPrices  fills these unit prices; the
 *   recipe's cost follows them again
 * @property {() => string} costName  what the cost field holds: "Recette" or "Prix d'achat"
 */

/**
 * @param {HTMLFormElement} form
 * @param {{state: import("../state.js").State, actions: ReturnType<typeof import("../actions.js").createActions>, onAdded: (trade: Trade) => void}} ctx
 * @returns {{refresh: () => void, fill: (trade: Trade) => void, recipe: RecipeHook}}
 */
export function mountEntryForm(form, { state, actions, onAdded }) {
  const el = {
    body: need(".form-body", form),
    item: /** @type {HTMLInputElement} */ (need("#f-item", form)),
    list: need("#f-item-list", form),
    cat: need("#f-cat", form),
    recipe: need("#recipeBox", form),
    cost: /** @type {HTMLInputElement} */ (need("#f-cost", form)),
    costName: need("#f-cost-name", form),
    missing: need("#f-missing", form),
    fm: need("#f-fm", form),
    fmFold: /** @type {HTMLDetailsElement} */ (need("#f-fm details", form)),
    lot: need("#f-lot", form),
    qty: /** @type {HTMLInputElement} */ (need("#f-qty", form)),
    runes: /** @type {HTMLInputElement} */ (need("#f-runes", form)),
    balance: need("#f-balance", form),
    investment: need("#f-investment .num", form),
    expected: /** @type {HTMLInputElement} */ (need("#f-exp", form)),
    date: /** @type {HTMLInputElement} */ (need("#f-date", form)),
    sold: /** @type {HTMLInputElement} */ (need("#f-sold", form)),
    tax: /** @type {HTMLSelectElement} */ (need("#f-tax", form)),
    lastSale: need("#f-last", form),
    preview: need("#f-preview b", form),
    submit: /** @type {HTMLButtonElement} */ (need("#f-submit", form)),
    reset: /** @type {HTMLButtonElement} */ (need("#f-reset", form)),
  };

  const draft = new EntryDraft(() => state.get().prices);
  /** Kamas and runes before and after forging. */
  const balanceInputs = /** @type {HTMLInputElement[]} */ ($$("[data-bal]", el.fm));
  const balanceKey = (/** @type {HTMLInputElement} */ input) =>
    /** @type {keyof import("../domain/fm.js").FmBalance} */ (input.dataset.bal);
  /** The ingredients are unfolded; they start folded for each new item. */
  let recipeOpen = false;

  const costName = () => (draft.buying ? "Prix d'achat" : "Recette");
  /** The amount typed in a field: null when empty, NaN when unreadable. @param {HTMLInputElement} input */
  const amountIn = (input) => (input.value.trim() ? evaluateKamas(input.value) : null);

  // ----- showing the draft -----
  /** Writes an amount of the draft, unless the field already says it, maybe in another way ("1.2m"). */
  function showAmount(/** @type {HTMLInputElement} */ input, /** @type {number|null} */ amount) {
    if (!Object.is(amountIn(input), amount)) input.value = isKamas(amount) ? formatKamas(amount) : "";
  }

  /** Shows everything that follows from the amounts typed, leaving the field being typed alone. */
  function showAmounts() {
    showAmount(el.cost, draft.cost);
    showAmount(el.expected, draft.expected);
    const { investment } = draft;
    // The recipe, the last trade or a calculation can make a refused amount right without typing in it.
    if (isKamas(investment)) clearInvalid(el.cost);
    if (isKamas(draft.expected)) clearInvalid(el.expected);
    el.investment.textContent = formatKamas(investment);
    el.runes.classList.toggle("none", !draft.fmTotal);
    el.missing.textContent = draft.missingPrices ? `${draft.missingPrices} sans prix` : "";
    const use = $("#r-use", el.recipe);
    if (use) {
      use.hidden = !draft.offersComputedCost;
      need("#r-tot", use).textContent = formatKamas(draft.ingredientsTotal);
    }
    // After the auction tax, which is not spelled out.
    const p = draft.plannedProfit(taxFromChoice(el.tax.value));
    el.preview.textContent = p == null ? "—" : `${formatKamas(p)} (${formatPercent(ratioPercent(p, investment))})`;
    el.preview.className = `num ${p == null ? "" : signClass(p)}`.trim();
  }

  /** Shows the FM cost: read only, and with its subtraction on hover, once the balance gives it. */
  function showFm() {
    const spent = balanceSpent(draft.balance);
    const { kb = 0, rb = 0, ka = 0, ra = 0 } = draft.balance;
    const calc = `(${formatKamas(kb)} + ${formatKamas(rb)}) − (${formatKamas(ka)} + ${formatKamas(ra)})`;
    const afterIsHigher = spent != null && spent < 0;
    el.balance.textContent = afterIsHigher ? "Après > Avant" : formatKamas(spent);
    el.balance.className = afterIsHigher ? "neg" : "";
    // A usable amount already shows in the cost field: only the warning shows.
    el.balance.hidden = !afterIsHigher;
    el.runes.title = spent == null ? "" : afterIsHigher ? calc : `= ${calc}`;
    el.runes.readOnly = balanceCost(draft.balance) != null;
    el.runes.value = formatKamas(draft.fmTotal);
  }

  /** Shows the FM cost and its balance, once the draft changed them. */
  function showFmFields() {
    for (const input of balanceInputs) showAmount(input, draft.balance[balanceKey(input)] ?? null);
    showFm();
  }

  /** The number of crafts, asked for a recipe only; the amounts are for all of them. */
  function showLot() {
    el.lot.hidden = !draft.crafted;
    if (document.activeElement !== el.qty) el.qty.value = String(draft.qty);
    const tag = draft.crafted && draft.qty > 1 ? ` ×${draft.qty}` : "";
    $$(".lot-tag", form).forEach((span) => (span.textContent = tag));
    $$("td[data-q]", el.recipe).forEach((td) => (td.textContent = `${Number(td.dataset.q) * draft.qty}×`));
  }

  /** Redraws the ingredients of the recipe. */
  function showRecipe() {
    const item = draft.crafted;
    el.recipe.innerHTML = item ? recipeHtml(item) : "";
    showLot();
    form.dispatchEvent(new Event("recipechange"));
  }

  /** @param {import("../domain/entry-draft.js").CraftItem} item */
  function recipeHtml(item) {
    const { catalog } = state.get();
    const rows = item.recipe.map(([id, qty]) => {
      const p = draft.priceOf(id);
      const name = esc(catalog.ingredientName(id));
      return `<tr><td class="q num" data-q="${qty}"></td><td>${name}</td><td class="r"><input type="text" class="kamas" data-ing="${id}" value="${p != null ? formatKamas(p) : ""}" placeholder="prix/u" aria-label="Prix unitaire ${name}"></td></tr>`;
    });
    return `<details class="fold" data-fold="ing"${recipeOpen ? " open" : ""}>
      <summary title="Prix des ingrédients" aria-label="Prix des ingrédients">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>
      </summary>
      <table>
        <thead><tr><td colspan="2">${plural(item.recipe.length, "ingrédient")}</td><th>Prix à l'unité</th></tr></thead>
        <tbody>${rows.join("")}</tbody>
      </table>
    </details>
    <button type="button" class="btn small" id="r-use" hidden>Utiliser le coût calculé : <b class="num" id="r-tot"></b></button>`;
  }

  /** Shows the draft, apart from FM, after a change that is not typing in a field. */
  function showDraft() {
    $$("button", el.cat).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === draft.cat)));
    el.costName.textContent = costName();
    showRecipe();
    showAmounts();
  }

  // ----- type and item -----
  el.cat.addEventListener("click", (e) => {
    const b = closest(e, "button");
    if (!b) return;
    draft.catChosen = true;
    draft.setCategory(b.dataset.v === CATEGORY.RESALE ? CATEGORY.RESALE : CATEGORY.CRAFT);
    showDraft();
  });

  const pastOf = (/** @type {string} */ name) => itemHistory(state.get().trades).get(normalize(name));
  /** The item with this name, when the catalog has its recipe. @param {string} name */
  function craftItemOf(name) {
    const item = state.get().catalog.findByName(name);
    return item?.recipe ? { id: item.id, recipe: item.recipe } : null;
  }

  /** Shows the latest sale of the item typed, under the planned sale. */
  function showLastSale() {
    const sale = el.item.value.trim() ? pastOf(el.item.value)?.lastSale : null;
    el.lastSale.hidden = !sale;
    const lot = sale && sale.qty > 1 ? ` les ${sale.qty}` : "";
    el.lastSale.textContent = sale
      ? `Dernière vente : ${formatKamas(sale.price)}${lot} (${formatShortDate(sale.date)})`
      : "";
  }

  /** Follows the item typed, and the catalog or remembered prices once loaded. */
  function syncItem() {
    showLastSale();
    if (draft.setItem(craftItemOf(el.item.value))) {
      recipeOpen = false;
      showFmFields();
    }
    showDraft();
  }

  attachAutocomplete({
    input: el.item,
    list: el.list,
    getSuggestions: (q) => state.get().catalog.suggest(q, itemHistory(state.get().trades)),
    onInput: syncItem,
    onPick: (s) => {
      // Default the category and amounts to what the player did last time with this item.
      const past = pastOf(s.name);
      if (past && !draft.catChosen) draft.setCategory(past.last.cat);
      syncItem();
      if (past) {
        draft.prefill(past.last);
        showFmFields();
        showDraft();
      }
      el.cost.focus();
    },
  });

  // ----- recipe helper -----
  el.recipe.addEventListener("input", (e) => {
    const input = /** @type {HTMLInputElement} */ (e.target);
    if (!input.dataset.ing) return;
    draft.typeUnitPrice(input.dataset.ing, amountIn(input));
    showAmounts();
  });
  el.recipe.addEventListener("click", (e) => {
    if (!closest(e, "#r-use")) return;
    draft.useComputedCost();
    showAmounts();
  });
  el.recipe.addEventListener(
    "toggle",
    (e) => {
      const fold = /** @type {HTMLDetailsElement} */ (e.target);
      if (fold.dataset.fold) recipeOpen = fold.open;
    },
    true, // it does not bubble
  );
  closeOnClickOutside(
    () => /** @type {HTMLDetailsElement[]} */ ($$("details.fold[open]", form)),
    (fold) => (fold.open = false),
  );
  el.qty.addEventListener("input", () => {
    draft.setQuantity(Number(el.qty.value.trim()));
    showLot();
    showAmounts();
  });

  // ----- FM -----
  // Its 0 is replaced by what is typed, and comes back when the field is left empty.
  for (const event of ["focus", "click"]) {
    el.runes.addEventListener(event, () => {
      if (el.runes.value === "0") el.runes.select();
    });
  }
  el.runes.addEventListener("blur", () => {
    if (!el.runes.value.trim()) showFm();
  });
  el.fm.addEventListener("input", (e) => {
    const input = /** @type {HTMLInputElement} */ (e.target);
    if (input === el.runes) draft.typeRunes(amountIn(input));
    else if (input.dataset.bal) {
      draft.typeBalance(balanceKey(input), amountIn(input));
      showFm();
    }
    showAmounts();
  });

  // ----- amounts -----
  el.cost.addEventListener("input", () => {
    draft.typeCost(amountIn(el.cost));
    showAmounts();
  });
  el.expected.addEventListener("input", () => {
    draft.expected = amountIn(el.expected);
    showAmounts();
  });
  el.tax.addEventListener("change", () => {
    saveTaxPreference(el.tax.value);
    showAmounts();
  });

  // ----- starting again -----
  /** Empties the fields; the draft is shown by the caller. */
  function clear() {
    form.reset();
    draft.clear();
    recipeOpen = false;
    [el.item, el.date, el.cost, el.expected].forEach(clearInvalid);
    el.body.scrollTop = 0;
    el.date.value = todayIso();
    el.tax.value = loadTaxPreference();
    el.fmFold.open = false;
    showLastSale();
  }
  function reset() {
    clear();
    showFmFields();
    showDraft();
  }
  /** "Refaire": fills the form from a past trade, dated today and not sold. @param {Trade} trade */
  function fill(trade) {
    clear();
    el.item.value = trade.item;
    el.tax.value = newTradeTaxChoice(trade);
    draft.fill(trade, craftItemOf(trade.item));
    showLastSale();
    showFmFields();
    showDraft();
    form.scrollIntoView({ block: "nearest", behavior: "smooth" });
    el.cost.focus();
  }
  el.reset.addEventListener("click", () => {
    reset();
    el.item.focus();
  });

  // ----- submit -----
  /** Where a refused field shows. The sale date of a trade already sold is today's: only the date can be wrong. */
  const inputs = {
    item: el.item,
    date: el.date,
    cost: el.cost,
    expected: el.expected,
    soldDate: el.date,
  };
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    runAction(
      el.submit,
      async () => {
        const trade = draft.toTrade({
          item: el.item.value,
          date: el.date.value || todayIso(),
          tax: taxFromChoice(el.tax.value),
          soldOn: el.sold.checked ? todayIso() : null,
        });
        if (trade.item.trim() && !isKamas(trade.cost)) {
          // Named as on the form, where the investment is not a field of its own.
          throw new ActionError(
            `${costName()} : montant illisible, écris par ex. 1.8m ou 1 800 000.`,
            undefined,
            isKamas(trade.expected) ? ["cost"] : ["cost", "expected"],
          );
        }
        const { trade: saved, warning } = await actions.addTrade(trade, draft.unitPrices);
        reset();
        toast(warning ? `${saved.item} ajouté. ${warning}` : `${saved.item} ajouté`);
        onAdded(saved);
        el.item.focus();
      },
      inputs,
    );
  });

  el.date.value = todayIso();
  el.tax.innerHTML = newTradeTaxOptions();

  return {
    /** Re-render parts that depend on loaded data (catalog, remembered prices). */
    refresh: syncItem,
    fill,
    recipe: {
      current() {
        const item = draft.crafted;
        if (!item) return null;
        const { catalog } = state.get();
        const ingredients = item.recipe.map(([id]) => ({ id, name: catalog.ingredientName(id) }));
        return { id: item.id, ingredients };
      },
      costName,
      setUnitPrices(prices) {
        draft.setUnitPrices(prices);
        showDraft();
      },
    },
  };
}
