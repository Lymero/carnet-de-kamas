/**
 * @file "Nouvelle opération" form: item autocomplete, category and origin (crafted or
 * bought) toggles, recipe and FM cost helper, and profit preview.
 *
 * The form owns its own draft state (what is being typed). It reads app state
 * for history and remembered prices, and submits through `actions.addTrade`.
 */

import { CATEGORY, LOT_MAX } from "../config.js";
import { recipeCost } from "../data/catalog.js";
import { formatShortDate, todayIso } from "../domain/dates.js";
import { evaluateKamas, formatKamas, formatPercent, isKamas, ratioPercent, signClass } from "../domain/kamas.js";
import { itemHistory } from "../domain/stats.js";
import { normalize } from "../domain/text.js";
import { profit } from "../domain/trade.js";
import { attachAutocomplete } from "./autocomplete.js";
import { closeOnClickOutside } from "./dismiss.js";
import {
  loadTaxPreference,
  newTradeTaxChoice,
  newTradeTaxOptions,
  saveTaxPreference,
  taxFromChoice,
} from "./hdv-tax.js";
import { $, $$, esc, runAction, toast } from "./dom.js";

/**
 * @typedef {Object} RecipeHook  Lets the screenshot reader (ui/purchase-import.js) fill the recipe.
 * @property {() => {id: number, ingredients: {id: number, name: string}[], slot: HTMLElement}|null} current
 *   the recipe shown, with a place for the screenshot buttons; null when none is shown.
 *   The form fires "recipechange" each time it redraws the recipe box.
 * @property {(prices: Record<string, number>) => void} setUnitPrices  fills these unit prices; the
 *   investment follows the computed cost again
 */

/**
 * @param {HTMLFormElement} form
 * @param {{state: ReturnType<typeof import("../state.js").createState>, actions: ReturnType<typeof import("../actions.js").createActions>, onAdded: (trade: import("../domain/trade.js").Trade) => void}} ctx
 * @returns {{refresh: () => void, fill: (trade: import("../domain/trade.js").Trade) => void, recipe: RecipeHook}}
 */
export function mountEntryForm(form, { state, actions, onAdded }) {
  const el = {
    item: /** @type {HTMLInputElement} */ ($("#f-item", form)),
    list: $("#f-item-list", form),
    cat: $("#f-cat", form),
    origin: $("#f-origin", form),
    recipe: $("#recipeBox", form),
    cost: /** @type {HTMLInputElement} */ ($("#f-cost", form)),
    expected: /** @type {HTMLInputElement} */ ($("#f-exp", form)),
    date: /** @type {HTMLInputElement} */ ($("#f-date", form)),
    sold: /** @type {HTMLInputElement} */ ($("#f-sold", form)),
    tax: /** @type {HTMLSelectElement} */ ($("#f-tax", form)),
    lastSale: $("#f-last", form),
    preview: $("#f-preview b", form),
    submit: /** @type {HTMLButtonElement} */ ($("#f-submit", form)),
    reset: /** @type {HTMLButtonElement} */ ($("#f-reset", form)),
  };

  /** Draft state of the recipe helper. `costFollowsRecipe` turns off once the user edits the cost by hand. */
  const draft = {
    cat: CATEGORY.CRAFT,
    /** With type Craft/FM: the item was bought to be forged, so it has a purchase price and no recipe. */
    bought: false,
    /** The player clicked the origin for this entry: picking an item no longer changes it. */
    originChosen: false,
    /** @type {number|null} Purchase price of a bought item; the investment is this plus FM. */
    buy: null,
    /** @type {import("../data/catalog.js").CatalogItem|null} */ craftItem: null,
    /**
     * Unit prices typed or filled for this item. Null: the field was emptied, so the price
     * remembered from earlier trades no longer counts either.
     * @type {Record<string, number|null>}
     */
    unitPrices: {},
    runes: 0,
    /**
     * Kamas and rune value held before and after forging (kb, rb, ka, ra). When a "before" and an
     * "after" are set, what was spent, (kb + rb) − (ka + ra), is the FM cost of the whole operation:
     * it replaces the FM cost typed, and the ingredients still count on top.
     * @type {Partial<Record<"kb"|"rb"|"ka"|"ra", number>>}
     */
    balance: {},
    /** Number of crafts: multiplies the ingredient quantities. Unit prices stay per unit; FM is a total. */
    qty: 1,
    costFollowsRecipe: true,
    /** Which folds are open (ingredients, FM); both start closed for each new item. */
    open: { ing: false, fm: false },
  };

  /**
   * The amounts last pre-filled from a past trade, as written in their fields. A field still
   * showing its pre-filled amount takes the next item's; one the player typed in is kept.
   * @type {{cost?: string, expected?: string}}
   */
  let prefilled = {};

  const priceOf = (id) => (id in draft.unitPrices ? (draft.unitPrices[id] ?? undefined) : state.get().prices[id]);
  /**
   * Kamas spent on forgemagie, read from the balance before and after: (kamas + runes before) −
   * (kamas + runes after). Null while a side is empty; negative when "after" is higher.
   */
  const balanceUsed = () => {
    const { kb, rb, ka, ra } = draft.balance;
    if ((kb == null && rb == null) || (ka == null && ra == null)) return null;
    return (kb ?? 0) + (rb ?? 0) - (ka ?? 0) - (ra ?? 0);
  };
  /** FM cost once the balance gives a usable amount; null otherwise (the cost typed counts then). */
  const balanceFm = () => {
    const used = balanceUsed();
    return used != null && used >= 0 ? used : null;
  };
  /** FM cost of the whole operation: from the balance when set, else the cost typed. */
  const runesTotal = () => balanceFm() ?? draft.runes;
  const ingredientsTotal = () => (draft.craftItem ? recipeCost(draft.craftItem.recipe, priceOf).total * draft.qty : 0);
  /** The item is priced from its recipe (when the catalog has one). */
  const crafting = () => draft.cat === CATEGORY.CRAFT && !draft.bought;
  /** The item is priced from what it was bought for, plus FM. */
  const buying = () => draft.cat === CATEGORY.CRAFT && draft.bought;
  const currentRecipeTotal = () => (draft.craftItem ? ingredientsTotal() + runesTotal() : 0);
  const runesValue = () => {
    const v = balanceFm() ?? draft.runes;
    return v ? formatKamas(v) : "";
  };
  /** The number of crafts in the recipe header, so it shows while folded. */
  const qtyTag = () => (draft.qty > 1 ? ` · ×${draft.qty}` : "");
  const balanceInput = (key, label) =>
    `<td class="r"><input type="text" class="kamas" data-bal="${key}" value="${draft.balance[key] != null ? formatKamas(draft.balance[key]) : ""}" placeholder="0" aria-label="${key[0] === "k" ? "Kamas" : "Valeur des runes"} ${label.toLowerCase()}"></td>`;
  /** What the balance gives: the amount (or the "after is higher" warning) and the subtraction. */
  const balanceSummary = () => {
    const used = balanceUsed();
    if (used == null) return { text: "—", calc: "", cls: "muted" };
    const { kb = 0, rb = 0, ka = 0, ra = 0 } = draft.balance;
    const calc = `(${formatKamas(kb)} + ${formatKamas(rb)}) − (${formatKamas(ka)} + ${formatKamas(ra)})`;
    if (used < 0) return { text: "Après > Avant", calc, cls: "neg" };
    return { text: formatKamas(used), calc: `= ${calc}`, cls: "" };
  };

  // ----- category and origin -----
  /** Writes an amount in the investment field; zero leaves it empty. @param {number} amount */
  const showCost = (amount) => {
    el.cost.value = amount ? formatKamas(amount) : "";
  };
  /** The purchase price is what the investment typed leaves once the FM cost is taken out. */
  function buyFromCost() {
    const buy = evaluateKamas(el.cost.value) - runesTotal();
    draft.buy = isKamas(buy) ? buy : null;
  }
  /**
   * @param {string} cat
   * @param {boolean} [bought]  the item was bought, not crafted; only matters for Craft/FM
   */
  function setType(cat, bought = draft.bought) {
    const wasBuying = buying();
    const typed = el.cost.value.trim();
    // A craft's cost, computed or copied from the last one, is not a purchase price.
    const craftCost =
      crafting() &&
      (typed === prefilled.cost ||
        (draft.craftItem && draft.costFollowsRecipe && evaluateKamas(typed) === currentRecipeTotal()));
    Object.assign(draft, { cat, bought });
    const press = (/** @type {HTMLElement} */ group, /** @type {string} */ value) =>
      $$("button", group).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === value)));
    press(el.cat, cat);
    press(el.origin, bought ? "bought" : "crafted");
    el.origin.hidden = cat !== CATEGORY.CRAFT;
    if (buying() && !wasBuying) {
      if (typed && !craftCost) buyFromCost();
      else showCost((draft.buy ?? 0) + runesTotal());
    } else if (wasBuying && crafting() && draft.craftItem) {
      draft.costFollowsRecipe = true;
      showCost(currentRecipeTotal());
      prefilled.cost = el.cost.value; // not typed: picking an item may replace it
    }
    renderRecipe();
    updatePreview();
  }
  /** Where the item of a past trade came from; a plain resale does not say, so nothing changes. */
  const originOf = (/** @type {import("../domain/trade.js").Trade} */ trade) =>
    trade.cat === CATEGORY.CRAFT ? Boolean(trade.bought) : draft.bought;
  el.cat.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    draft.originChosen = false;
    setType(b.dataset.v);
  });
  el.origin.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    draft.originChosen = true;
    setType(CATEGORY.CRAFT, b.dataset.v === "bought");
  });

  // ----- item + autocomplete -----
  const pastOf = (name) => itemHistory(state.get().trades).get(normalize(name));
  /** Shows the latest sale of the item typed, under the planned sale. */
  function showLastSale() {
    const sale = el.item.value.trim() ? pastOf(el.item.value)?.lastSale : null;
    el.lastSale.hidden = !sale;
    const lot = sale?.qty > 1 ? ` les ${sale.qty}` : "";
    el.lastSale.textContent = sale
      ? `Dernière vente : ${formatKamas(sale.price)}${lot} (${formatShortDate(sale.date)})`
      : "";
  }
  /**
   * Fills the investment and planned sale from the latest trade of the item picked, and for a
   * craft, its number of crafts. The investment is the one paid then, so it no longer follows
   * the recipe ("Utiliser le coût calculé" brings the computed cost back). For a bought item it
   * is split into purchase price and FM. A craft's cost is never copied to a bought item, nor
   * the other way round.
   * @param {import("../domain/stats.js").ItemHistory|undefined} past
   */
  function prefillFrom(past) {
    if (!past) return;
    const { last } = past;
    const free = (/** @type {"cost"|"expected"} */ key) => {
      const v = el[key].value.trim();
      return !v || v === prefilled[key];
    };
    const lastCrafted = last.cat === CATEGORY.CRAFT && !last.bought;
    const withRecipe = draft.craftItem && crafting();
    const qty = withRecipe && lastCrafted ? craftsIn(last) : null;
    if (qty && free("cost") && free("expected")) draft.qty = qty;
    if (free("cost") && isKamas(last.cost) && lastCrafted === crafting()) {
      el.cost.value = prefilled.cost = formatKamas(last.cost);
      if (withRecipe) draft.costFollowsRecipe = false;
      if (buying()) {
        Object.assign(draft, { runes: last.runes ?? 0, balance: {} });
        buyFromCost();
      }
    }
    if (free("expected") && isKamas(last.expected)) el.expected.value = prefilled.expected = formatKamas(last.expected);
    renderRecipe();
    updatePreview();
  }
  /**
   * Number of crafts a past trade recorded: its lot size, or for a trade saved before lots had
   * one, its first ingredient's quantity over the recipe's.
   * @param {import("../domain/trade.js").Trade} trade
   * @returns {number|null} null when the trade does not tell
   */
  function craftsIn(trade) {
    if (trade.qty != null) return trade.qty;
    const [id, perCraft] = draft.craftItem?.recipe[0] ?? [];
    const used = trade.recipe?.find(([i]) => i === id)?.[1];
    const n = used && perCraft ? used / perCraft : NaN;
    return Number.isInteger(n) && n >= 1 && n <= LOT_MAX ? n : null;
  }
  function syncItem() {
    showLastSale();
    const match = state.get().catalog.findByName(el.item.value);
    const craftItem = match?.recipe ? match : null;
    if (craftItem?.id !== draft.craftItem?.id) {
      Object.assign(draft, {
        craftItem,
        unitPrices: {},
        qty: 1,
        costFollowsRecipe: true,
      });
      // What was typed for a bought item does not depend on the recipe: it stays.
      if (!buying()) Object.assign(draft, { runes: 0, balance: {}, open: { ing: false, fm: false } });
    }
    renderRecipe();
  }
  attachAutocomplete({
    input: el.item,
    list: el.list,
    getSuggestions: (q) => state.get().catalog.suggest(q, itemHistory(state.get().trades)),
    onInput: syncItem,
    onPick: (s) => {
      // Default the type and amounts to what the player did last time with this item.
      const past = pastOf(s.name);
      if (past && !draft.originChosen) setType(past.lastCat, originOf(past.last));
      syncItem();
      prefillFrom(past);
      el.cost.focus();
    },
  });

  // ----- recipe helper -----
  /** The FM cost, typed or worked out from the balance before and after forging. */
  const fmBox = () => `<div class="recipe fm">
      <details class="fold" data-fold="fm"${draft.open.fm ? " open" : ""}>
        <summary><span>FM<span id="bal-used"></span></span><input type="text" class="kamas sum" id="f-runes" value="${runesValue()}" placeholder="—" aria-label="Coût FM"${balanceFm() == null ? "" : " readonly"}></summary>
        <table class="bal"><thead><tr><td></td><th>Kamas</th><th>Runes</th></tr></thead><tbody>
          <tr><td>Avant</td>${balanceInput("kb", "Avant")}${balanceInput("rb", "Avant")}</tr>
          <tr><td>Après</td>${balanceInput("ka", "Après")}${balanceInput("ra", "Après")}</tr>
        </tbody></table>
      </details>
    </div>`;
  function renderRecipe() {
    const item = draft.craftItem;
    if (buying()) {
      el.recipe.innerHTML = `<div class="recipe buy">
        <label for="f-buy">Prix d'achat</label>
        <input type="text" class="kamas" id="f-buy" value="${draft.buy != null ? formatKamas(draft.buy) : ""}" placeholder="—">
      </div>
      ${fmBox()}`;
      syncBalance();
      form.dispatchEvent(new Event("recipechange"));
      return;
    }
    if (!item || !crafting()) {
      el.recipe.innerHTML = "";
      form.dispatchEvent(new Event("recipechange"));
      return;
    }
    const { catalog } = state.get();
    const rows = item.recipe
      .map(([id, qty]) => {
        const p = priceOf(id);
        const name = esc(catalog.ingredientName(id));
        return `<tr><td class="q num" data-q="${qty}">${qty * draft.qty}×</td><td>${name}</td><td class="r"><input type="text" class="kamas" data-ing="${id}" value="${p != null ? formatKamas(p) : ""}" placeholder="prix/u" aria-label="Prix unitaire ${name}"></td></tr>`;
      })
      .join("");
    // The recipe (× crafts, ingredients), then FM in a box of its own: forging comes after the
    // craft and is counted once for the whole operation. Both fold with their subtotal in view;
    // the screenshot buttons stay under the recipe, folded or not.
    el.recipe.innerHTML = `<div class="recipe">
      <details class="fold" data-fold="ing"${draft.open.ing ? " open" : ""}>
        <summary><span>Recette · niv. ${item.level}<span class="muted" id="r-qty">${qtyTag()}</span></span><span class="num" id="r-ing"></span></summary>
        <table><tbody>
          <tr class="qty-row"><td></td><td><label for="f-qty">Crafts</label></td><td class="r"><span class="qty">×<input type="text" inputmode="numeric" id="f-qty" class="num" value="${draft.qty}" aria-label="Nombre de crafts"></span></td></tr>
          ${rows}
        </tbody></table>
      </details>
      <div class="slot"></div>
    </div>
    ${fmBox()}
    <div class="recipe-tot">
      <div class="tot"><span>Coût calculé</span><span class="num" id="r-tot">${formatKamas(currentRecipeTotal())}</span></div>
      ${draft.costFollowsRecipe ? "" : `<button type="button" class="btn small" id="r-use">Utiliser le coût calculé</button>`}
    </div>`;
    syncBalance();
    form.dispatchEvent(new Event("recipechange"));
  }
  el.recipe.addEventListener("input", (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t.id === "f-qty") return setQuantity(t.value);
    const value = evaluateKamas(t.value);
    // Unreadable or negative amounts count as "no price yet".
    if (t.dataset.ing) {
      // An emptied field means no price: the remembered one stops counting too.
      draft.unitPrices[t.dataset.ing] = isKamas(value) ? value : null;
    } else if (t.id === "f-buy") {
      draft.buy = isKamas(value) ? value : null;
    } else if (t.id === "f-runes") {
      draft.runes = isKamas(value) ? value : 0;
    } else if (t.dataset.bal) {
      const key = /** @type {"kb"|"rb"|"ka"|"ra"} */ (t.dataset.bal);
      if (isKamas(value)) draft.balance[key] = value;
      else delete draft.balance[key];
      syncBalance();
    } else return;
    refreshTotals();
  });
  /** Updates the live difference and shows it, read only, in the FM cost once it is set. */
  function syncBalance() {
    const { text, calc, cls } = balanceSummary();
    const used = $("#bal-used", el.recipe);
    used.textContent = text;
    used.className = cls;
    // A usable amount already shows in the cost field: only the "after is higher" warning shows.
    used.hidden = cls !== "neg";
    const runes = /** @type {HTMLInputElement} */ ($("#f-runes", el.recipe));
    runes.title = calc; // the subtraction, on hover
    runes.readOnly = balanceFm() != null;
    runes.value = runesValue();
    syncSubtotals();
  }
  /** Subtotals on the folds, so the cost reads without opening them. */
  function syncSubtotals() {
    const ingredients = $("#r-ing", el.recipe); // absent for a bought item
    if (ingredients) ingredients.textContent = ingredientsTotal() ? formatKamas(ingredientsTotal()) : "—";
  }
  el.recipe.addEventListener(
    "toggle",
    (e) => {
      const fold = /** @type {HTMLDetailsElement} */ (e.target);
      if (fold.dataset?.fold) draft.open[/** @type {"ing"|"fm"} */ (fold.dataset.fold)] = fold.open;
    },
    true,
  );
  closeOnClickOutside(
    () => /** @type {HTMLDetailsElement[]} */ ($$("details.fold[open]", el.recipe)),
    (fold) => (fold.open = false),
  );
  function refreshTotals() {
    if (buying()) {
      showCost((draft.buy ?? 0) + runesTotal());
      updatePreview();
      return;
    }
    $("#r-tot", el.recipe).textContent = formatKamas(currentRecipeTotal());
    syncSubtotals();
    if (draft.costFollowsRecipe) {
      showCost(currentRecipeTotal());
      updatePreview();
    }
  }
  /**
   * Changes the number of crafts. Ingredient quantities, the computed cost, and the
   * investment and planned sale already typed follow; the FM cost, a total, does not.
   * @param {string} raw
   */
  function setQuantity(raw) {
    const n = Number(raw.trim());
    if (!Number.isInteger(n) || n < 1 || n > LOT_MAX || n === draft.qty) return;
    const ratio = n / draft.qty;
    draft.qty = n;
    $$("td[data-q]", el.recipe).forEach((td) => {
      td.textContent = `${Number(td.dataset.q) * n}×`;
    });
    $("#r-qty", el.recipe).textContent = qtyTag();
    const scale = (/** @type {HTMLInputElement} */ input) => {
      const v = evaluateKamas(input.value);
      if (input.value.trim() && isKamas(v)) input.value = formatKamas(Math.round(v * ratio));
    };
    scale(el.expected);
    if (!draft.costFollowsRecipe) scale(el.cost);
    refreshTotals();
    updatePreview();
  }
  el.recipe.addEventListener("click", (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    // The FM total in the fold's header is typed in: clicking it must not fold or unfold.
    if (target.id === "f-runes") return e.preventDefault();
    if (target.id !== "r-use") return;
    draft.costFollowsRecipe = true;
    el.cost.value = formatKamas(currentRecipeTotal());
    renderRecipe();
    updatePreview();
  });

  // ----- amounts + preview -----
  el.cost.addEventListener("input", () => {
    if (buying()) {
      // The two stay in step: typing the investment sets the purchase price.
      buyFromCost();
      /** @type {HTMLInputElement} */ ($("#f-buy", el.recipe)).value = draft.buy != null ? formatKamas(draft.buy) : "";
    } else if (draft.craftItem && crafting() && draft.costFollowsRecipe) {
      draft.costFollowsRecipe = false;
      renderRecipe();
    }
    updatePreview();
  });
  el.expected.addEventListener("input", updatePreview);
  el.tax.addEventListener("change", () => {
    saveTaxPreference(el.tax.value);
    updatePreview();
  });
  function updatePreview() {
    const cost = evaluateKamas(el.cost.value);
    const expected = evaluateKamas(el.expected.value);
    const planned = { cost, expected, sold: false, soldPrice: null, ...taxFromChoice(el.tax.value) };
    if (Number.isNaN(cost) || Number.isNaN(expected)) {
      el.preview.textContent = "—";
      el.preview.className = "num";
      return;
    }
    // After the auction tax, which is not spelled out.
    const p = profit(/** @type {import("../domain/trade.js").Trade} */ (planned));
    el.preview.textContent = `${formatKamas(p)} (${formatPercent(ratioPercent(p, cost))})`;
    el.preview.className = `num ${signClass(p)}`;
  }

  // ----- submit -----
  function reset() {
    form.reset();
    prefilled = {};
    el.date.value = todayIso();
    el.tax.value = loadTaxPreference();
    Object.assign(draft, {
      originChosen: false,
      buy: null,
      craftItem: null,
      unitPrices: {},
      runes: 0,
      balance: {},
      qty: 1,
      costFollowsRecipe: true,
      open: { ing: false, fm: false },
    });
    setType(draft.cat);
    showLastSale();
  }
  /**
   * Fills the form from a past trade to record it again ("Refaire"): same item, type, planned
   * price and auction tax, dated today and not sold. A craft keeps its number of crafts and FM
   * cost; ingredients take the remembered prices, else the ones paid then. The investment follows
   * the recipe when it did on that trade, else it is the amount typed then. A bought item keeps
   * its purchase price and FM cost.
   * @param {import("../domain/trade.js").Trade} trade
   */
  function fill(trade) {
    reset();
    el.item.value = trade.item;
    setType(trade.cat, originOf(trade));
    syncItem();
    el.expected.value = formatKamas(trade.expected);
    el.tax.value = newTradeTaxChoice(trade);
    const item = draft.craftItem;
    const withRecipe = Boolean(item && crafting() && trade.recipe?.length);
    if (item && withRecipe) {
      const [firstId, firstQty] = item.recipe[0];
      const line = trade.recipe.find(([id]) => id === firstId);
      const qty = line ? line[1] / firstQty : 1;
      draft.qty = Number.isInteger(qty) && qty >= 1 && qty <= LOT_MAX ? qty : 1;
      for (const [id, , price] of trade.recipe) {
        if (price != null && state.get().prices[id] == null) draft.unitPrices[id] = price;
      }
      draft.runes = trade.runes ?? 0;
      const pastTotal = trade.recipe.reduce((s, [, q, p]) => s + q * (p ?? 0), 0) + (trade.runes ?? 0);
      draft.costFollowsRecipe = pastTotal === trade.cost;
    } else draft.costFollowsRecipe = false;
    const followed = withRecipe && draft.costFollowsRecipe && currentRecipeTotal();
    el.cost.value = formatKamas(followed ? currentRecipeTotal() : trade.cost);
    if (buying()) {
      draft.runes = trade.runes ?? 0;
      buyFromCost();
    }
    renderRecipe();
    updatePreview();
    form.scrollIntoView({ block: "nearest", behavior: "smooth" });
    el.cost.focus();
  }
  el.reset.addEventListener("click", () => {
    reset();
    el.item.focus();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    runAction(el.submit, async () => {
      const sold = el.sold.checked;
      const expected = evaluateKamas(el.expected.value);
      /** @type {Omit<import("../domain/trade.js").Trade, "id">} */
      const trade = {
        date: el.date.value || todayIso(),
        item: el.item.value,
        cat: draft.cat,
        cost: evaluateKamas(el.cost.value),
        expected,
        sold,
        soldPrice: sold ? expected : null,
        soldDate: sold ? todayIso() : null,
        ...taxFromChoice(el.tax.value),
      };
      if (buying()) {
        trade.bought = true;
        trade.runes = runesTotal();
      } else if (draft.craftItem && crafting()) {
        trade.recipe = draft.craftItem.recipe.map(([id, qty]) => [id, qty * draft.qty, priceOf(id) ?? null]);
        trade.runes = runesTotal();
        if (draft.qty > 1) trade.qty = draft.qty;
      }
      const { trade: saved, warning } = await actions.addTrade(trade, draft.unitPrices);
      reset();
      toast(warning ? `${saved.item} ajouté. ${warning}` : `${saved.item} ajouté`);
      onAdded(saved);
      el.item.focus();
    });
  });

  el.date.value = todayIso();
  el.tax.innerHTML = newTradeTaxOptions();

  return {
    /** Re-render parts that depend on loaded data (catalog, remembered prices). */
    refresh: syncItem,
    fill,
    recipe: {
      current() {
        const item = draft.craftItem;
        const slot = $(".slot", el.recipe);
        if (!item || !crafting() || !slot) return null;
        const { catalog } = state.get();
        const ingredients = item.recipe.map(([id]) => ({ id, name: catalog.ingredientName(id) }));
        return { id: item.id, ingredients, slot };
      },
      setUnitPrices(prices) {
        Object.assign(draft.unitPrices, prices);
        draft.costFollowsRecipe = true;
        showCost(currentRecipeTotal());
        renderRecipe();
        updatePreview();
      },
    },
  };
}
