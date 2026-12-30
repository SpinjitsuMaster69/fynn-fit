import test from "node:test";
import assert from "node:assert/strict";
import { newerPlan } from "../calendar.js";

const plan = (o = {}) => ({ kind: "fynnfit-plan", start: "2027-01-04", weeks: [{ sets: 3, reps: 10 }], exercises: { a: { name: "A" } }, sites: {}, schedule: {},
  sessions: { X: { name: "X", items: [{ ex: "a", sets: 3, lo: 6, hi: 8 }] } }, ...o });

test("Nur eine neuere und vollständige Fassung wird übernommen, der Schlüssel bleibt", () => {
  const mine = plan({ calendar: { key: "geheim" } });
  assert.equal(newerPlan(mine, plan()), null, "ohne Fassungsnummer");
  assert.deepEqual(newerPlan(mine, plan({ rev: 1 })).calendar, { key: "geheim" });
  assert.equal(newerPlan({ ...mine, rev: 1 }, plan({ rev: 1 })), null, "gleiche Fassung");
  assert.equal(newerPlan(mine, plan({ rev: 2, exercises: {} })), null, "kaputter Plan");
  assert.equal(newerPlan(mine, null), null);
});
