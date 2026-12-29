import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../calendar.js";
import * as L from "../logic.js";

const plan = { sessions: { A: {}, B: {}, C1: {} }, schedule: { 2: { session: "A" }, 5: { ask: "matches", none: "C1", one: "B", two: null } }, days: { "2027-01-06": { note: "x" } } };
const cal = { v: 1, weekends: { "2027-01-09": "none" }, changes: [{ id: "a", text: "A auf Freitag", dates: ["2027-01-05", "2027-01-08"], days: { "2027-01-05": { note: "Termin" }, "2027-01-08": { session: "A" } } }] };
const at = (p, s, g) => L.dayPlan(p, L.fromIso(s), g);

test("Kalender verschiebt Einheiten und lässt sich zurücknehmen", () => {
  const v = C.withCalendar(plan, cal);
  assert.equal(at(v, "2027-01-05").session, null);
  assert.equal(at(v, "2027-01-08").session, "A");
  assert.equal(v.days["2027-01-06"].note, "x");
  assert.equal(at(C.withCalendar(plan, cal, ["a"]), "2027-01-05").session, "A");
  assert.equal(C.withCalendar(plan, null), plan);
});
test("Eigene Antwort zum Wochenende geht vor", () => {
  const k = "2027-01-09";
  assert.equal(C.weekendMatches(undefined, cal, k), "none");
  assert.equal(C.weekendMatches("two", cal, k), "two");
  assert.equal(C.weekendMatches("ask", cal, k), undefined);
  assert.equal(C.weekendMatches(undefined, null, k), undefined);
});
test("Unpassende Kalender werden abgelehnt", () => {
  assert.equal(C.checkCalendar(plan, cal), true);
  assert.equal(C.checkCalendar(plan, { ...cal, weekends: { "2027-01-09": "x" } }), false);
  assert.equal(C.checkCalendar(plan, { ...cal, changes: [{ ...cal.changes[0], days: { "2027-01-05": { session: "Z" } } }] }), false);
  assert.equal(C.checkCalendar(plan, null), false);
});
test("Hinweise nur für die nächsten Tage", () => {
  assert.equal(C.upcoming(cal, "2027-01-08", "2027-01-20").length, 1);
  assert.equal(C.upcoming(cal, "2027-01-09", "2027-01-20").length, 0);
});
test("Entschlüsseln klappt nur mit dem richtigen Schlüssel", async () => {
  const b64 = (u) => Buffer.from(u).toString("base64"), raw = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(cal)));
  const file = { iv: b64(iv), data: b64(new Uint8Array(data)) };
  assert.deepEqual(await C.decrypt(b64(raw), file), cal);
  await assert.rejects(C.decrypt(b64(new Uint8Array(32)), file));
});
