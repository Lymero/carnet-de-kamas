/**
 * @file The auction-house tax choice, shared by the entry form, the sale form and the
 * edit dialog: its <option> lists, and the one the entry form starts with.
 */

import { HDV_TAX } from "../config.js";

/** @typedef {Pick<import("../domain/trade.js").Trade, "hdvTax"|"repriced">} Tax */

const PREFERENCE_KEY = "carnet-de-kamas.hdvTax";

/** @type {Readonly<Record<string, {label: string, tax: Tax}>>} by <option> value: the rate, "+" when the price was updated */
const CHOICES = Object.freeze({
  2: { label: "2 %", tax: { hdvTax: HDV_TAX.LISTING } },
  "2+": { label: "2 % + prix modifié", tax: { hdvTax: HDV_TAX.LISTING, repriced: true } },
  1: { label: "1 % (ancien tarif)", tax: { hdvTax: HDV_TAX.OLD_PRICE_UPDATE } },
  0: { label: "Aucune", tax: { hdvTax: HDV_TAX.NONE } },
});

/** Explains the "prix modifié" choice, as the tooltip of the <select>. */
export const TAX_HINT =
  "Prix modifié à l'HDV : 2 % du prix prévu, plus 2 % du nouveau prix s'il a baissé, ou 2 % de l'augmentation s'il a monté.";

/** @param {Tax} tax @returns {string} the <option> value for that tax */
function choiceOf({ hdvTax, repriced }) {
  return repriced ? `${hdvTax}+` : String(hdvTax);
}

/**
 * @param {string[]} choices
 * @param {string} selected
 * @returns {string} HTML (labels are constants, nothing to escape)
 */
function options(choices, selected) {
  return choices
    .map((c) => `<option value="${c}" ${c === selected ? "selected" : ""}>${CHOICES[c].label}</option>`)
    .join("");
}

/**
 * The <option> elements for an existing trade. The rate from before Dofus 3.8 is only
 * there for a trade that already has it.
 * @param {Tax} tax the trade's
 * @returns {string} HTML
 */
export function taxOptions(tax) {
  const selected = choiceOf(tax);
  return options(["2", "2+", ...(selected === "1" ? ["1"] : []), "0"], selected);
}

/** The <option> elements for a new trade, whose price cannot have changed yet. @returns {string} HTML */
export function newTradeTaxOptions() {
  return options(["2", "0"], loadTaxPreference());
}

/** The new-trade <option> value closest to a past trade's tax. @param {Tax} tax @returns {string} */
export const newTradeTaxChoice = (tax) => (tax.hdvTax === HDV_TAX.NONE ? "0" : "2");

/** @param {string} choice an <option> value @returns {Tax} */
export const taxFromChoice = (choice) => CHOICES[choice].tax;

/**
 * The choice the entry form starts with: the last one made on this browser, else the
 * listing tax, since most sales go through the auction house. Storage can be
 * unavailable (private window, blocked site data): the default is used then.
 * @returns {string} an <option> value
 */
export function loadTaxPreference() {
  try {
    return localStorage.getItem(PREFERENCE_KEY) === "0" ? "0" : "2";
  } catch {
    return "2";
  }
}

/** @param {string} choice an <option> value */
export function saveTaxPreference(choice) {
  try {
    localStorage.setItem(PREFERENCE_KEY, choice);
  } catch {
    // Not remembered on this browser; the choice still applies to this trade.
  }
}
