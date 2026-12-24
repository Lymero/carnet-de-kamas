import { test } from "node:test";
import assert from "node:assert/strict";
import { balanceSpent, fmSessions, withFmSessions } from "../src/js/domain/fm.js";
import { normalizeTrade, splitSale } from "../src/js/domain/trade.js";

const forged = normalizeTrade("t1", {
  date: "2026-12-23",
  item: "Jugement de Thanatena",
  cost: 8_336_000,
  expected: 13_980_000,
  runes: 350_000,
});
const second = { date: "2026-12-24", amount: 480_000 };

test("a session costs what was held before minus what is held after", () => {
  assert.equal(balanceSpent({ kb: 10_000_000, rb: 3_000_000, ka: 8_000_000, ra: 2_000_000 }), 3_000_000);
  assert.equal(balanceSpent({ kb: 500, ka: 200 }), 300, "runes are optional");
  assert.equal(balanceSpent({ kb: 100, ka: 200 }), -100);
  assert.equal(balanceSpent({ kb: 100 }), null);
  assert.equal(balanceSpent({}), null);
});

test("FM recorded without sessions counts as one, on the trade's date", () => {
  assert.deepEqual(fmSessions(forged), [{ date: "2026-12-23", amount: 350_000 }]);
  assert.deepEqual(fmSessions({ ...forged, runes: 0 }), []);
  assert.deepEqual(fmSessions({ ...forged, runes: undefined }), []);
});

test("the FM cost and the investment follow the sessions", () => {
  const two = withFmSessions(forged, [second, ...fmSessions(forged)]);
  assert.equal(two.runes, 830_000);
  assert.equal(two.cost, 8_816_000);
  assert.deepEqual(two.fmSessions, [{ date: "2026-12-23", amount: 350_000 }, second], "oldest first");
  assert.equal(forged.runes, 350_000, "must not mutate");

  const none = withFmSessions(two, []);
  assert.equal(none.cost, 7_986_000);
  assert.ok(!("runes" in none) && !("fmSessions" in none));
  assert.equal(withFmSessions({ ...forged, cost: 100_000 }, []).cost, 0, "never negative");
});

test("stored sessions are kept only when well formed and equal to the FM cost", () => {
  const two = withFmSessions(forged, [...fmSessions(forged), second]);
  assert.deepEqual(normalizeTrade("t1", { ...two }), two);
  const bad = [
    [{ date: "2026-12-23", amount: 1 }],
    [{ date: "<b>", amount: 830_000 }],
    [{ date: "2026-12-23", amount: "830000" }],
    [null],
    [],
    "x",
  ];
  for (const sessions of bad) {
    const t = normalizeTrade("t1", { ...two, fmSessions: sessions });
    assert.ok(!("fmSessions" in t), JSON.stringify(sessions));
    assert.equal(t.runes, 830_000, "the FM cost is kept");
  }
  assert.ok(!("fmSessions" in normalizeTrade("t1", { ...two, runes: undefined })));
});

test("selling part of a lot shares each session, to the kama", () => {
  const sessions = [1, 1, 1, 99_998].map((amount) => ({ date: "2026-12-23", amount }));
  const lot = withFmSessions({ ...forged, runes: 0, qty: 10 }, sessions);
  const { sold, rest } = splitSale(lot, 4, 1, "2026-12-25", "t2");
  for (const part of [sold, /** @type {any} */ (rest)]) {
    assert.equal(
      part.fmSessions.reduce((sum, s) => sum + s.amount, 0),
      part.runes,
    );
    assert.ok(part.fmSessions.every((s) => s.amount >= 0));
    assert.deepEqual(normalizeTrade(part.id, part).fmSessions, part.fmSessions, "kept when read back");
  }
  assert.equal(sold.runes + rest.runes, lot.runes);
});
