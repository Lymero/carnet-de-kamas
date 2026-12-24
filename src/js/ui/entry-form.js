/**
 * @file "Nouvelle opération" form: item autocomplete, type toggle (crafted or bought),
 * recipe and FM cost helpers, and profit preview.
 *
 * What the trade cost is typed in two parts, and their sum is its investment: the recipe's cost
 * (a craft) or the purchase price (a bought item), then FM, often 0.
 *
 * The form owns its own draft state (what is being typed). It reads app state
 * for history and remembered prices, and submits through `actions.addTrade`.
 */

import { ActionError } from "../actions.js";
import { CATEGORY, LOT_MAX } from "../config.js";
import { recipeCost } from "../data/catalog.js";
import { formatShortDate, todayIso } from "../domain/dates.js";
import { evaluateKamas, formatKamas, formatPercent, isKamas, ratioPercent, signClass } from "../domain/kamas.js";
import { itemHistory } from "../domain/stats.js";
import { normalize, plural } from "../domain/text.js";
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
import { $, $$, clearInvalid, esc, runAction, toast } from "./dom.js";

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
 * @param {{state: ReturnType<typeof import("../state.js").createState>, actions: ReturnType<typeof import("../actions.js").createActions>, onAdded: (trade: import("../domain/trade.js").Trade) => void}} ctx
 * @returns {{refresh: () => void, fill: (trade: import("../domain/trade.js").Trade) => void, recipe: RecipeHook}}
 */
export function mountEntryForm(form, { state, actions, onAdded }) {
  const el = {
    body: $(".form-body", form),
    item: /** @type {HTMLInputElement} */ ($("#f-item", form)),
    list: $("#f-item-list", form),
    cat: $("#f-cat", form),
    recipe: $("#recipeBox", form),
    cost: /** @type {HTMLInputElement} */ ($("#f-cost", form)),
    costName: $("#f-cost-name", form),
    missing: $("#f-missing", form),
    fm: $("#f-fm", form),
    fmFold: /** @type {HTMLDetailsElement} */ ($("#f-fm details", form)),
    lot: $("#f-lot", form),
    qty: /** @type {HTMLInputElement} */ ($("#f-qty", form)),
    runes: /** @type {HTMLInputElement} */ ($("#f-runes", form)),
    balance: $("#f-balance", form),
    investment: $("#f-investment", form),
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
    /** @type {import("../domain/trade.js").Trade["cat"]} */ cat: CATEGORY.CRAFT,
    /** The player clicked the type for this entry: picking an item no longer changes it. */
    catChosen: false,
    /** The purchase price typed, kept while the type is switched to a craft and back. */
    bought: "",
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
    /** The ingredients are unfolded; they start folded for each new item. */
    open: false,
  };

  /**
   * The amounts last pre-filled from a past trade, as written in their fields. A field still
   * showing its pre-filled amount takes the next item's; one the player typed in is kept.
   * The FM cost, not a field to compare, is kept as a number.
   * @type {{cost?: string, expected?: string, runes?: number}}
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
  const crafting = () => draft.cat === CATEGORY.CRAFT;
  /** The item is priced from what it was bought for, plus FM. */
  const buying = () => draft.cat === CATEGORY.RESALE;
  const costName = () => (buying() ? "Prix d'achat" : "Recette");
  /** The investment: the recipe's cost or the purchase price, plus FM. NaN until that cost is readable. */
  const investment = () => {
    const cost = evaluateKamas(el.cost.value);
    return isKamas(cost) ? cost + runesTotal() : NaN;
  };
  const runesValue = () => formatKamas(balanceFm() ?? draft.runes);
  /** The number of crafts, asked for a recipe only; the amounts are for all of them. */
  function syncLot() {
    const lot = Boolean(crafting() && draft.craftItem);
    el.lot.hidden = !lot;
    if (document.activeElement !== el.qty) el.qty.value = String(draft.qty);
    $$(".lot-tag", form).forEach((tag) => (tag.textContent = lot && draft.qty > 1 ? ` ×${draft.qty}` : ""));
  }
  /** What the balance gives: the amount (or the "after is higher" warning) and the subtraction. */
  const balanceSummary = () => {
    const used = balanceUsed();
    if (used == null) return { text: "—", calc: "", cls: "muted" };
    const { kb = 0, rb = 0, ka = 0, ra = 0 } = draft.balance;
    const calc = `(${formatKamas(kb)} + ${formatKamas(rb)}) − (${formatKamas(ka)} + ${formatKamas(ra)})`;
    if (used < 0) return { text: "Après > Avant", calc, cls: "neg" };
    return { text: formatKamas(used), calc: `= ${calc}`, cls: "" };
  };

  // ----- category -----
  /** Writes what the item cost, without FM; zero leaves the field empty. @param {number} amount */
  const showCost = (amount) => {
    el.cost.value = amount ? formatKamas(amount) : "";
  };
  /** The cost was typed by hand: neither empty, computed from the recipe nor pre-filled. */
  const costTyped = () => {
    const value = el.cost.value.trim();
    const computed = crafting() && draft.craftItem && draft.costFollowsRecipe;
    return value !== "" && value !== prefilled.cost && !(computed && evaluateKamas(value) === ingredientsTotal());
  };
  /** @param {import("../domain/trade.js").Trade["cat"]} cat */
  function setCategory(cat) {
    const wasBuying = buying();
    // A craft's cost, computed or copied from the last one, is not a purchase price.
    const typed = costTyped();
    draft.cat = cat;
    $$("button", el.cat).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === cat)));
    el.costName.textContent = costName();
    if (buying() && !wasBuying) {
      if (!typed) el.cost.value = draft.bought;
    } else if (wasBuying && crafting() && draft.craftItem) {
      draft.bought = el.cost.value;
      draft.costFollowsRecipe = true;
      showCost(ingredientsTotal());
      prefilled.cost = el.cost.value; // not typed: picking an item may replace it
    }
    renderRecipe();
    updatePreview();
  }
  el.cat.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    draft.catChosen = true;
    setCategory(b.dataset.v === CATEGORY.RESALE ? CATEGORY.RESALE : CATEGORY.CRAFT);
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
   * Fills the cost, FM and planned sale from the latest trade of the item picked, and for a
   * craft, its number of crafts. The cost is the one paid then, so it no longer follows the
   * recipe unless the prices still give the same ("Utiliser le coût calculé" brings the computed
   * cost back). A craft's cost is never copied to a bought item, nor the other way round.
   * @param {import("../domain/stats.js").ItemHistory|undefined} past
   */
  function prefillFrom(past) {
    if (!past) return;
    const { last } = past;
    const free = (/** @type {"cost"|"expected"} */ key) => {
      const v = el[key].value.trim();
      return !v || v === prefilled[key];
    };
    const withRecipe = draft.craftItem && crafting();
    const qty = withRecipe && last.cat === CATEGORY.CRAFT ? craftsIn(last) : null;
    if (qty && free("cost") && free("expected")) draft.qty = qty;
    if (free("cost") && isKamas(last.cost) && last.cat === draft.cat) {
      const { cost, runes } = splitCost(last);
      el.cost.value = prefilled.cost = formatKamas(cost);
      Object.assign(draft, { runes, balance: {} });
      prefilled.runes = runes;
      if (withRecipe) draft.costFollowsRecipe = cost === ingredientsTotal();
    }
    if (free("expected") && isKamas(last.expected)) el.expected.value = prefilled.expected = formatKamas(last.expected);
    renderRecipe();
    syncFm();
    updatePreview();
  }
  /**
   * A past trade's investment in the form's two parts. An FM cost above it (an investment edited
   * since) cannot be taken out: the whole is then the cost.
   * @param {import("../domain/trade.js").Trade} trade
   */
  function splitCost({ cost, runes = 0 }) {
    return isKamas(cost - runes) ? { cost: cost - runes, runes } : { cost, runes: 0 };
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
      const typed = costTyped();
      Object.assign(draft, { craftItem, unitPrices: {}, qty: 1, costFollowsRecipe: !typed, open: false });
      // What was filled for the item before goes; what was typed stays.
      if (draft.runes === prefilled.runes) draft.runes = 0;
      if (crafting() && !typed) {
        showCost(ingredientsTotal()); // the prices remembered from earlier trades
        prefilled.cost = el.cost.value;
      }
      syncFm();
      updatePreview();
    }
    renderRecipe();
  }
  attachAutocomplete({
    input: el.item,
    list: el.list,
    getSuggestions: (q) => state.get().catalog.suggest(q, itemHistory(state.get().trades)),
    onInput: syncItem,
    onPick: (s) => {
      // Default the category and amounts to what the player did last time with this item.
      const past = pastOf(s.name);
      if (past && !draft.catChosen) setCategory(past.last.cat);
      syncItem();
      prefillFrom(past);
      el.cost.focus();
    },
  });

  // ----- recipe helper -----
  function renderRecipe() {
    const item = draft.craftItem;
    if (buying() || !item) {
      el.recipe.innerHTML = "";
      syncLot();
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
    el.recipe.innerHTML = `<details class="fold" data-fold="ing"${draft.open ? " open" : ""}>
      <summary title="Prix des ingrédients" aria-label="Prix des ingrédients">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>
      </summary>
      <table>
        <thead><tr><td colspan="2">${plural(item.recipe.length, "ingrédient")}</td><th>Prix à l'unité</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </details>
    <button type="button" class="btn small" id="r-use" hidden>Utiliser le coût calculé : <b class="num" id="r-tot"></b></button>`;
    syncLot();
    syncComputed();
    form.dispatchEvent(new Event("recipechange"));
  }
  el.recipe.addEventListener("input", (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (!t.dataset.ing) return;
    const value = evaluateKamas(t.value);
    // Unreadable or negative amounts count as "no price yet". An emptied field means no price:
    // the remembered one stops counting too.
    draft.unitPrices[t.dataset.ing] = isKamas(value) ? value : null;
    refreshTotals();
  });

  el.qty.addEventListener("input", () => setQuantity(el.qty.value));

  // ----- FM -----
  // Its 0 is replaced by what is typed, and comes back when the field is left empty.
  for (const event of ["focus", "click"]) {
    el.runes.addEventListener(event, () => {
      if (el.runes.value === "0") el.runes.select();
    });
  }
  el.runes.addEventListener("blur", () => {
    if (!el.runes.value.trim()) syncBalance();
  });
  el.fm.addEventListener("input", (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    const value = evaluateKamas(t.value);
    if (t === el.runes) {
      draft.runes = isKamas(value) ? value : 0;
    } else if (t.dataset.bal) {
      const key = /** @type {"kb"|"rb"|"ka"|"ra"} */ (t.dataset.bal);
      if (isKamas(value)) draft.balance[key] = value;
      else delete draft.balance[key];
      syncBalance();
    }
    updatePreview();
  });
  /** Writes the FM cost and the balance in their fields. */
  function syncFm() {
    for (const input of /** @type {HTMLInputElement[]} */ ($$("[data-bal]", el.fm))) {
      const amount = draft.balance[/** @type {"kb"|"rb"|"ka"|"ra"} */ (input.dataset.bal)];
      input.value = amount != null ? formatKamas(amount) : "";
    }
    syncBalance();
  }
  /** Updates the live difference and shows it, read only, in the FM cost once it is set. */
  function syncBalance() {
    const { text, calc, cls } = balanceSummary();
    el.balance.textContent = text;
    el.balance.className = cls;
    // A usable amount already shows in the cost field: only the "after is higher" warning shows.
    el.balance.hidden = cls !== "neg";
    el.runes.title = calc; // the subtraction, on hover
    el.runes.readOnly = balanceFm() != null;
    el.runes.value = runesValue();
  }
  /**
   * What the amounts typed decide: the investment; the button that brings the computed cost back,
   * when the field has another one; and how many ingredients still have no price.
   */
  function syncComputed() {
    const total = investment();
    $(".num", el.investment).textContent = Number.isNaN(total) ? "—" : formatKamas(total);
    el.runes.classList.toggle("none", !runesTotal());
    const missing = crafting() && draft.craftItem ? recipeCost(draft.craftItem.recipe, priceOf).missing : 0;
    el.missing.textContent = missing ? `${missing} sans prix` : "";
    const use = $("#r-use", el.recipe);
    if (use) {
      const computed = ingredientsTotal();
      $("#r-tot", use).textContent = formatKamas(computed);
      use.hidden = draft.costFollowsRecipe || !computed || evaluateKamas(el.cost.value) === computed;
    }
  }
  el.recipe.addEventListener(
    "toggle",
    (e) => {
      const fold = /** @type {HTMLDetailsElement} */ (e.target);
      if (fold.dataset?.fold) draft.open = fold.open;
    },
    true,
  );
  closeOnClickOutside(
    () => /** @type {HTMLDetailsElement[]} */ ($$("details.fold[open]", form)),
    (fold) => (fold.open = false),
  );
  function refreshTotals() {
    if (draft.costFollowsRecipe && draft.craftItem && crafting()) showCost(ingredientsTotal());
    updatePreview();
  }
  /**
   * Changes the number of crafts. Ingredient quantities, the computed cost, and the
   * cost and planned sale already typed follow; the FM cost, a total, does not.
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
    syncLot();
    const scale = (/** @type {HTMLInputElement} */ input) => {
      const v = evaluateKamas(input.value);
      if (input.value.trim() && isKamas(v)) input.value = formatKamas(Math.round(v * ratio));
    };
    scale(el.expected);
    if (!draft.costFollowsRecipe) scale(el.cost);
    refreshTotals();
  }
  el.recipe.addEventListener("click", (e) => {
    if (!(/** @type {HTMLElement} */ (e.target).closest("#r-use"))) return;
    draft.costFollowsRecipe = true;
    refreshTotals();
  });

  // ----- amounts + preview -----
  el.cost.addEventListener("input", () => {
    if (draft.craftItem) draft.costFollowsRecipe = false;
    updatePreview();
  });
  el.expected.addEventListener("input", updatePreview);
  el.tax.addEventListener("change", () => {
    saveTaxPreference(el.tax.value);
    updatePreview();
  });
  function updatePreview() {
    const cost = investment();
    const expected = evaluateKamas(el.expected.value);
    // The recipe, the last trade or a calculation can make a refused amount right without typing in it.
    if (isKamas(cost)) clearInvalid(el.cost);
    if (isKamas(expected)) clearInvalid(el.expected);
    syncComputed();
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
    [el.item, el.date, el.cost, el.expected].forEach(clearInvalid);
    el.body.scrollTop = 0;
    prefilled = {};
    el.date.value = todayIso();
    el.tax.value = loadTaxPreference();
    Object.assign(draft, {
      catChosen: false,
      bought: "",
      craftItem: null,
      unitPrices: {},
      runes: 0,
      balance: {},
      qty: 1,
      costFollowsRecipe: true,
      open: false,
    });
    el.fmFold.open = false;
    syncFm();
    setCategory(draft.cat);
    showLastSale();
  }
  /**
   * Fills the form from a past trade to record it again ("Refaire"): same item, type, planned
   * price and auction tax, dated today and not sold. A craft keeps its number of crafts and FM
   * cost; ingredients take the remembered prices, else the ones paid then. Its cost follows the
   * recipe when it did on that trade, else it is the amount typed then. A bought item keeps its
   * purchase price and FM cost.
   * @param {import("../domain/trade.js").Trade} trade
   */
  function fill(trade) {
    reset();
    el.item.value = trade.item;
    setCategory(trade.cat);
    syncItem();
    el.expected.value = formatKamas(trade.expected);
    el.tax.value = newTradeTaxChoice(trade);
    const { cost, runes } = splitCost(trade);
    draft.runes = prefilled.runes = runes;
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
      const pastTotal = trade.recipe.reduce((s, [, q, p]) => s + q * (p ?? 0), 0);
      draft.costFollowsRecipe = pastTotal === cost;
    } else draft.costFollowsRecipe = false;
    const followed = withRecipe && draft.costFollowsRecipe && ingredientsTotal();
    el.cost.value = formatKamas(followed || cost);
    syncFm();
    renderRecipe();
    updatePreview();
    form.scrollIntoView({ block: "nearest", behavior: "smooth" });
    el.cost.focus();
  }
  el.reset.addEventListener("click", () => {
    reset();
    el.item.focus();
  });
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
        const sold = el.sold.checked;
        const expected = evaluateKamas(el.expected.value);
        /** @type {Omit<import("../domain/trade.js").Trade, "id">} */
        const trade = {
          date: el.date.value || todayIso(),
          item: el.item.value,
          cat: draft.cat,
          cost: investment(),
          expected,
          sold,
          soldPrice: sold ? expected : null,
          soldDate: sold ? todayIso() : null,
          ...taxFromChoice(el.tax.value),
        };
        if (runesTotal()) trade.runes = runesTotal();
        if (crafting() && draft.craftItem) {
          trade.recipe = draft.craftItem.recipe.map(([id, qty]) => [id, qty * draft.qty, priceOf(id) ?? null]);
          trade.runes = runesTotal();
          if (draft.qty > 1) trade.qty = draft.qty;
        }
        if (trade.item.trim() && !isKamas(trade.cost)) {
          // Named as on the form, where the investment is not a field of its own.
          throw new ActionError(
            `${costName()} : montant illisible, écris par ex. 1.8m ou 1 800 000.`,
            undefined,
            isKamas(expected) ? ["cost"] : ["cost", "expected"],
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
        const item = draft.craftItem;
        if (!item || !crafting()) return null;
        const { catalog } = state.get();
        const ingredients = item.recipe.map(([id]) => ({ id, name: catalog.ingredientName(id) }));
        return { id: item.id, ingredients };
      },
      costName,
      setUnitPrices(prices) {
        Object.assign(draft.unitPrices, prices);
        draft.costFollowsRecipe = true;
        showCost(ingredientsTotal());
        renderRecipe();
        updatePreview();
      },
    },
  };
}
