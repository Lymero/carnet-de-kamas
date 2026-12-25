import { test } from "node:test";
import assert from "node:assert/strict";
import { ImportError, createActions } from "../src/js/actions.js";
import { createMemoryStore } from "../src/js/data/store.js";
import { createState } from "../src/js/state.js";

const draft = {
  date: "2026-11-18",
  item: " Cape d'Ogivol ",
  cat: "craft",
  cost: 2_000_000,
  expected: 2_800_000,
  sold: false,
  soldPrice: null,
  soldDate: null,
};

function setup({ store = createMemoryStore() } = {}) {
  const state = createState({ trades: [], prices: {} });
  store.subscribe((trades) => state.set({ trades }));
  return { store, state, actions: createActions({ store, state }) };
}

test("actions add, sell and remove trades through the store", async () => {
  const { state, actions } = setup();
  const { trade, warning } = await actions.addTrade(draft, { 10: 1_000 });
  assert.equal(warning, null);
  assert.equal(trade.item, "Cape d'Ogivol", "name is trimmed");
  assert.equal(state.get().trades.length, 1);
  assert.deepEqual(state.get().prices, { 10: 1_000 });

  await actions.sell(trade, 3_000_000, "2026-11-20");
  assert.equal(state.get().trades[0].soldPrice, 3_000_000);

  await actions.removeTrade(trade.id);
  assert.equal(state.get().trades.length, 0);
});

test("actions reject invalid input with a readable message", async () => {
  await assert.rejects(setup().actions.addTrade({ ...draft, cost: NaN }), /Investissement/);
  await assert.rejects(setup().actions.addTrade({ ...draft, item: " " }), /nom de l'objet/);
});

test("a sale dated before the trade is refused", async () => {
  const { actions } = setup();
  const { trade } = await actions.addTrade(draft);
  await assert.rejects(actions.sell(trade, 1, "2026-11-01"), /avant/);
});

test("rememberPrices writes only valid prices that changed", async () => {
  const store = createMemoryStore();
  const written = [];
  const spy = { ...store, savePrices: async (changes) => (written.push(changes), store.savePrices(changes)) };
  const { state, actions } = setup({ store: spy });
  state.set({ prices: { 1: 100 } });

  await actions.rememberPrices({ 1: 100, 2: 200, 3: -5, 4: NaN, 5: 1.5 });
  assert.deepEqual(written, [{ 2: 200 }], "only the new, valid price is sent");
  assert.deepEqual(state.get().prices, { 1: 100, 2: 200 });

  await actions.rememberPrices({ 2: 200 });
  assert.equal(written.length, 1, "nothing changed, nothing written");
});

test("a failed price save never undoes the trade", async () => {
  const store = createMemoryStore();
  const failing = {
    ...store,
    savePrices: async () => {
      throw { code: "unavailable" };
    },
  };
  const { state, actions } = setup({ store: failing });
  const { trade, warning } = await actions.addTrade(draft, { 1: 100 });
  assert.equal(state.get().trades[0].id, trade.id);
  assert.match(warning, /Prix non mémorisés/);
});

test("importDrafts saves in order and reports progress", async () => {
  const { state, actions } = setup();
  const seen = [];
  const n = await actions.importDrafts([draft, { ...draft, cost: 1 }], (done, total) => seen.push(`${done}/${total}`));
  assert.equal(n, 2);
  assert.deepEqual(seen, ["1/2", "2/2"]);
  assert.equal(state.get().trades.length, 2);
});

test("importDrafts stops at the first failure and says how many were saved", async () => {
  const store = createMemoryStore();
  let calls = 0;
  const flaky = {
    ...store,
    save: async (t) => {
      calls += 1;
      if (calls === 2) throw { code: "write_failed", message: "disque plein" };
      return store.save(t);
    },
  };
  const { state, actions } = setup({ store: flaky });
  const drafts = [draft, { ...draft, cost: 1 }, { ...draft, cost: 2 }];
  const error = await actions.importDrafts(drafts).catch((e) => e);
  assert.ok(error instanceof ImportError);
  assert.equal(error.saved, 1);
  assert.match(error.message, /^1 importées, puis arrêt : Enregistrement impossible.*disque plein/);
  assert.equal(state.get().trades.length, 1);

  // Retrying with the remaining drafts completes the import without duplicates.
  await actions.importDrafts(drafts.slice(error.saved));
  assert.deepEqual(
    state
      .get()
      .trades.map((t) => t.cost)
      .sort((a, b) => a - b),
    [1, 2, 2_000_000],
  );
});

test("a sale can record another tax, as when the price was updated at the HDV", async () => {
  const { state, actions } = setup();
  const { trade } = await actions.addTrade({ ...draft, hdvTax: 2 });
  await actions.sell(trade, 3_000_000, "2026-11-20", { hdvTax: 2, repriced: true });
  assert.equal(state.get().trades[0].repriced, true);
  await actions.sell(state.get().trades[0], 3_000_000, "2026-11-20");
  assert.equal(state.get().trades[0].repriced, true, "the trade's own tax by default");
});

test("selling part of a lot leaves the rest for sale", async () => {
  const { state, actions } = setup();
  const { trade } = await actions.addTrade({ ...draft, qty: 10, hdvTax: 2 });
  const sold = await actions.sell(trade, 1_500_000, "2026-11-20", { hdvTax: 2, repriced: true }, 4);
  const byId = Object.fromEntries(state.get().trades.map((t) => [t.id, t]));
  assert.equal(Object.keys(byId).length, 2);
  assert.deepEqual([byId[sold.id].qty, byId[sold.id].cost, byId[sold.id].repriced], [4, 800_000, true]);
  assert.deepEqual([byId[trade.id].qty, byId[trade.id].cost, byId[trade.id].sold], [6, 1_200_000, false]);
  assert.ok(!("repriced" in byId[trade.id]), "the rest keeps its own tax");

  await assert.rejects(actions.sell(byId[trade.id], 1, "2026-11-20", { hdvTax: 2 }, 7), /Quantité vendue invalide/);
  await actions.sell(byId[trade.id], 2_000_000, "2026-11-21");
  assert.equal(state.get().trades.filter((t) => !t.sold).length, 0, "selling the rest sells the trade itself");
});

test("a refused trade names the fields to correct", async () => {
  const { actions } = setup();
  await assert.rejects(actions.addTrade({ ...draft, item: " ", expected: NaN }), (error) => {
    assert.deepEqual(error.fields, ["item", "expected"]);
    assert.match(error.message, /nom de l'objet/, "the first problem is the one told");
    return true;
  });
  const { trade } = await actions.addTrade(draft);
  await assert.rejects(actions.sell(trade, 1, "2026-11-20", trade, 5), { fields: ["qty"] });
});

test("undoing a sale puts the trade back for sale as it was", async () => {
  const { state, actions } = setup();
  const { trade } = await actions.addTrade({ ...draft, hdvTax: 2 });
  const sold = await actions.sell(trade, 3_000_000, "2026-11-20", { hdvTax: 2, repriced: true });
  await actions.undoSale(trade, sold);
  const [back, ...others] = state.get().trades;
  assert.equal(others.length, 0);
  assert.deepEqual(
    [back.id, back.sold, back.soldPrice, back.soldDate, back.hdvTax, back.repriced],
    [trade.id, false, null, null, 2, undefined],
  );
});

test("undoing a partial sale puts the lot back together", async () => {
  const { state, actions } = setup();
  const { trade } = await actions.addTrade({ ...draft, cost: 1_000_001, runes: 333, qty: 7, hdvTax: 2 });
  const sold = await actions.sell(trade, 1_500_000, "2026-11-20", { hdvTax: 2, repriced: true }, 3);
  assert.equal(state.get().trades.length, 2);
  await actions.undoSale(trade, sold);
  assert.equal(state.get().trades.length, 1);
  const [back] = state.get().trades;
  assert.deepEqual([back.id, back.qty, back.cost, back.runes, back.sold], [trade.id, 7, 1_000_001, 333, false]);
});

test("a sale changed since is not undone, so the later change is kept", async () => {
  const { state, actions } = setup();
  const { trade } = await actions.addTrade({ ...draft, qty: 4 });
  const sold = await actions.sell(trade, 1_500_000, "2026-11-20", trade, 1);
  const rest = state.get().trades.find((t) => t.id === trade.id);
  await actions.updateTrade({ ...rest, expected: 9_000_000 });
  await assert.rejects(actions.undoSale(trade, sold), /a changé depuis/);
  assert.equal(state.get().trades.find((t) => t.id === trade.id)?.expected, 9_000_000);

  await actions.removeTrade(sold.id);
  await assert.rejects(actions.undoSale(trade, sold), /a changé depuis/);
});

test("undoing a partial sale that cannot remove the sold part keeps the lot split", async () => {
  const store = createMemoryStore();
  let failing = false;
  const remove = async (id) => {
    if (failing) throw new Error("disk full");
    return store.remove(id);
  };
  const { state, actions } = setup({ store: { ...store, remove } });
  const { trade } = await actions.addTrade({ ...draft, qty: 4 });
  const sold = await actions.sell(trade, 1_500_000, "2026-11-20", trade, 1);
  failing = true;
  await assert.rejects(actions.undoSale(trade, sold), /Enregistrement impossible/);
  const quantities = state.get().trades.map((t) => t.qty ?? 1);
  assert.equal(
    quantities.reduce((a, b) => a + b),
    4,
    "no item counted twice",
  );
});

test("a partial sale whose second write fails is taken back", async () => {
  const store = createMemoryStore();
  const { state, actions } = setup({ store });
  const { trade } = await actions.addTrade({ ...draft, qty: 10 });
  const save = store.save;
  store.save = async (t) => {
    if (t.id === trade.id) throw new Error("disque plein");
    return save(t);
  };
  await assert.rejects(actions.sell(trade, 1_000_000, "2026-11-20", 0, 4), /Enregistrement impossible/);
  assert.deepEqual(
    state.get().trades.map((t) => [t.id, t.qty, t.sold]),
    [[trade.id, 10, false]],
  );
});

test("FM sessions are added to a recorded trade, and removed", async () => {
  const { state, actions } = setup();
  const { trade } = await actions.addTrade({ ...draft, runes: 350_000 });
  const session = { date: "2026-11-20", amount: 480_000 };
  await actions.addFmSession(trade.id, session);
  let now = state.get().trades[0];
  assert.deepEqual([now.cost, now.runes, now.fmSessions.length], [2_480_000, 830_000, 2]);

  // A change made in between is not lost: the session goes on the trade as it is now.
  await actions.updateTrade({ ...now, expected: 5_000_000 });
  await actions.removeFmSession(trade.id, session);
  now = state.get().trades[0];
  assert.deepEqual([now.cost, now.runes, now.expected], [2_000_000, 350_000, 5_000_000]);
  await assert.rejects(actions.removeFmSession(trade.id, session), /n'existe plus/);
  await assert.rejects(actions.addFmSession("gone", session), /n'existe plus/);
});

test("of several FM sessions on one date, only the one chosen is removed", async () => {
  const { state, actions } = setup();
  const { trade } = await actions.addTrade(draft);
  const date = "2026-11-20";
  for (const amount of [100_000, 250_000, 250_000]) await actions.addFmSession(trade.id, { date, amount });
  const amounts = () => state.get().trades[0].fmSessions.map((s) => s.amount);

  await actions.removeFmSession(trade.id, { date, amount: 250_000 });
  assert.deepEqual(amounts(), [100_000, 250_000], "one of two equal sessions stays");
  await actions.removeFmSession(trade.id, { date, amount: 250_000 });
  assert.deepEqual(amounts(), [100_000]);
  assert.equal(state.get().trades[0].cost, draft.cost + 100_000);
});

test("an FM session without a readable cost or date is refused, naming the field", async () => {
  const { state, actions } = setup();
  const { trade } = await actions.addTrade(draft);
  for (const amount of [NaN, 0, -5, 1.5]) {
    await assert.rejects(actions.addFmSession(trade.id, { date: "2026-11-20", amount }), { fields: ["runes"] });
  }
  await assert.rejects(actions.addFmSession(trade.id, { date: "", amount: 1 }), { fields: ["fmSessions"] });
  assert.equal(state.get().trades[0].cost, draft.cost);
});
