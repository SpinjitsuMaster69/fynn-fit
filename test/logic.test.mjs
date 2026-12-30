import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { MOVES, movePhase, frameAt, moveFiles, playerId, TOP_POINTS } from "../moves.js";
import { SHEETS } from "../sheets.js";
import { GUIDE } from "../guide.js";
import * as L from "../logic.js";

const plan = {
  kind: "fynnfit-plan", sites: { a1: "A", b1: "B" }, start: "2027-01-04",
  weeks: [{ sets: 3, reps: 15 }, { sets: 3, reps: 12 }, { sets: 4, reps: 8 }],
  schedule: { 1: { also: "Sport" }, 2: { session: "A" }, 5: { ask: "matches", none: "A", one: "B", two: null } },
  exercises: {
    squat: { name: "S", step: 2.5, pain: ["a1"] }, calf: { name: "C", step: 2.5, pain: ["b1"] },
    press: { name: "P", step: 2.5 }, ball: { name: "M", step: 1, start: 3, auto: false },
    box: { name: "B", step: 5, start: 40, auto: false, pain: ["a1", "b1"] },
  },
  sessions: {
    A: { name: "A", items: [{ task: "Rad" }, { ex: "press", sets: 3, lo: 4, hi: 5, pair: true }, { ex: "ball", sets: 3, lo: 3, hi: 3, toWeek: 1 },
      { ex: "box", sets: 3, lo: 3, hi: 3, fromWeek: 2, fallback: "ball" }, { ex: "squat", hsr: true }, { ex: "calf", hsr: true, maxSets: 3 }] },
    B: { name: "B", items: [{ ex: "squat", hsr: true, maxSets: 2, factor: 0.8 }] },
  },
};
const sites = Object.keys(plan.sites);
const day = (s) => L.fromIso(s);
const sess = (ex, w, reps, target, o = {}) => ({ id: o.date || "2027-01-05", date: o.date || "2027-01-05", end: o.end ?? null, checkin: o.checkin ?? null,
  entries: [{ ex, factor: o.factor ?? 1, level: o.level ?? 0, target, sets: reps.map((r) => ({ w, r, ...(o.clean === false ? { clean: false } : {}) })) }] });

test("Wochen zählen ab Montag, auch über die Sommerzeit", () => {
  assert.equal(L.weekOf(plan, day("2026-12-30")).status, "before");
  assert.equal(L.weekOf(plan, day("2027-01-04")).number, 1);
  assert.equal(L.weekOf(plan, day("2027-01-10")).number, 1);
  assert.equal(L.weekOf(plan, day("2027-01-11")).number, 2);
  assert.equal(L.weekOf(plan, day("2027-04-01")).status, "after");
  const long = { ...plan, weeks: Array(20).fill({ sets: 3, reps: 5 }) };
  assert.equal(L.weekOf(long, day("2027-03-29")).number, 13);
});
test("Freitag fragt nach Spieltagen und wählt die Einheit", () => {
  const fri = day("2027-01-08");
  assert.equal(L.dayPlan(plan, fri).ask, true);
  assert.equal(L.dayPlan(plan, fri, "one").session, "B");
  assert.equal(L.dayPlan(plan, fri, "two").session, null);
  assert.equal(L.weekendKey(fri), L.weekendKey(day("2027-01-10")));
});
test("Ausnahmen mit Datum gehen vor dem Wochentag", () => {
  const p = { ...plan, days: { "2027-01-08": { session: "B" }, "2027-01-04": {} } };
  assert.deepEqual(L.dayPlan(p, day("2027-01-08")), { session: "B", also: null, ask: false });
  assert.equal(L.dayPlan(p, day("2027-01-04")).also, null);
  assert.equal(L.dayPlan(p, day("2027-01-11")).also, "Sport");
  assert.ok(L.checkPlan({ ...p, days: { "2027-01-08": { session: "X" } } }));
});
test("Steigern nur, wenn alle Sätze oben geschafft sind", () => {
  const t = { sets: 3, lo: 4, hi: 5 }, p = plan.exercises.press;
  assert.deepEqual(L.suggest("press", p, t, []), { w: null, reason: "first" });
  assert.equal(L.suggest("press", p, t, [sess("press", 100, [5, 5, 5], t)]).w, 102.5);
  assert.equal(L.suggest("press", p, t, [sess("press", 100, [5, 5, 4], t)]).w, 100);
  assert.equal(L.suggest("press", p, t, [sess("press", 100, [5, 5], t)]).w, 100);
});
test("HSR: unsauberes Tempo steigert nicht, weniger Wiederholungen heißt mehr Gewicht", () => {
  const a = { sets: 3, lo: 15, hi: 15 }, b = { sets: 3, lo: 12, hi: 12 }, s = plan.exercises.squat;
  assert.equal(L.suggest("squat", s, a, [sess("squat", 60, [15, 15, 15], a, { clean: false })]).w, 60);
  assert.equal(L.suggest("squat", s, a, [sess("squat", 60, [15, 15, 15], a)]).w, 62.5);
  const w = L.suggest("squat", s, b, [sess("squat", 100, [15, 15, 15], a)]).w;
  assert.ok(w > 102.5 && w <= 110, String(w));
});
test("Schmerzstufen: halten, 20 % weniger, kein doppelter Abzug", () => {
  const t = { sets: 3, lo: 12, hi: 12 }, s = plan.exercises.squat, h = [sess("squat", 100, [12, 12, 12], t)];
  assert.equal(L.suggest("squat", s, t, h, { level: 1 }).w, 100);
  assert.equal(L.suggest("squat", s, t, h, { level: 2 }).w, 80);
  assert.equal(L.suggest("squat", s, t, h, { level: 2, factor: 0.8 }).w, 80);
  assert.equal(L.suggest("squat", s, t, [...h, sess("squat", 80, [12, 12, 12], t, { factor: 0.8 })]).base, 100);
  assert.equal(L.suggest("squat", s, t, [sess("squat", 100, [12, 12, 12], t, { end: { a1: 4, b1: 0 } })]).w, 100);
});
test("Grenzen der Schmerzskala und Nachwirkung der letzten Einheit", () => {
  assert.deepEqual([0, 3, 4, 5, 6, 10].map(L.painLevel), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual(L.siteLevels(sites, { a1: 1, b1: 0, a1Worse: true }, []), { a1: 2, b1: 0 });
  assert.deepEqual(L.siteLevels(sites, { a1: 0, b1: 0 }, [{ end: { a1: 0, b1: 7 } }]), { a1: 0, b1: 2 });
});
test("Einheit: Reihenfolge im Wechsel, Box Jumps ab Woche 2 und nicht bei Schmerz", () => {
  const w1 = L.buildSession(plan, "A", L.weekOf(plan, day("2027-01-05")), {}, []);
  assert.deepEqual(w1.blocks.map((b) => b.ex || "task"), ["task", "press", "ball", "squat", "calf"]);
  assert.deepEqual(w1.order.slice(1, 5), [[1, 0], [2, 0], [1, 1], [2, 1]]);
  const wk = L.weekOf(plan, day("2027-01-12"));
  assert.equal(L.buildSession(plan, "A", wk, {}, []).blocks[2].ex, "box");
  const hurt = L.buildSession(plan, "A", wk, { b1: 1 }, []).blocks[2];
  assert.equal(hurt.ex, "ball"); assert.equal(hurt.swapped, true);
  const w3 = L.buildSession(plan, "A", L.weekOf(plan, day("2027-01-19")), {}, []).blocks;
  assert.deepEqual([w3[3].sets, w3[4].sets, w3[3].hi], [4, 3, 8]);
});
test("Leichte Einheit ohne Vorwert zählt als normal, sonst nicht", () => {
  const w = L.weekOf(plan, day("2027-01-08")), t = { sets: 3, lo: 15, hi: 15 };
  assert.equal(L.buildSession(plan, "B", w, {}, []).blocks[0].factor, 1);
  const b = L.buildSession(plan, "B", w, {}, [sess("squat", 100, [15, 15, 15], t)]).blocks[0];
  assert.equal(b.suggestion.w, 80); assert.ok(b.factor < 1);
});
test("Warnung nach zwei schlechteren Wochen", () => {
  const s = (date, a1) => ({ date, checkin: { a1, b1: 0 } });
  assert.deepEqual(L.worsening(sites, [s("2027-01-05", 1), s("2027-01-12", 2), s("2027-01-19", 3)], day("2027-01-20")), ["a1"]);
  assert.deepEqual(L.worsening(sites, [s("2027-01-05", 1), s("2027-01-12", 2), s("2027-01-19", 2)], day("2027-01-20")), []);
});
test("Plan-Prüfung und Zusammenführen", () => {
  assert.equal(L.checkPlan(plan), null);
  assert.ok(L.checkPlan({})); assert.ok(L.checkPlan({ ...plan, sessions: { A: { name: "x", items: [{ ex: "nix", sets: 1, hi: 1 }] } } }));
  assert.deepEqual(L.mergeSessions([{ id: "b", v: 1 }], [{ id: "b", v: 0 }, { id: "a" }]), [{ id: "a" }, { id: "b", v: 1 }]);
});

test("Tempo: 3 Sekunden Vorlauf, dann 3 hin und 3 zurück", () => {
  assert.deepEqual(L.tempoAt(0, "down", 8), { state: "lead", left: 3, rep: 0, move: 0, height: 1 });
  assert.deepEqual(L.tempoAt(4.5, "down", 8), { state: "run", dir: "down", left: 2, rep: 1, move: 0.5, height: 0.5 });
  assert.equal(L.tempoAt(6, "down", 8).height, 0);
  assert.equal(L.tempoAt(7, "down", 8).dir, "up");
  assert.equal(L.tempoAt(9, "down", 8).rep, 2);
  assert.equal(L.tempoAt(4, "up", 8).dir, "up");
  assert.equal(L.tempoAt(6, "up", 8).height, 1);
  assert.equal(L.tempoAt(3 + 47.9, "up", 8).rep, 8);
  assert.equal(L.tempoAt(3 + 48, "up", 8).state, "done");
});

test("Figuren und Anleitungen passen zusammen", () => {
  assert.deepEqual(Object.keys(MOVES).sort(), Object.keys(GUIDE).sort());
  for (const [id, [how, mind]] of Object.entries(GUIDE)) assert.ok(how.length + mind.length >= 3 && how.length + mind.length <= 6, id);
  const ids = [...Object.keys(MOVES), ...Array.from({ length: TOP_POINTS + 1 }, (_, i) => playerId(i))];
  assert.deepEqual(Object.keys(SHEETS).sort(), ids.sort());
  for (const id of ids) {
    const seen = new Set();
    for (let t = 0; t < 14; t += 0.02) { const k = frameAt(id, movePhase(id, t, SHEETS[id].n > 30)); assert.ok(Number.isInteger(k) && k >= 0 && k < SHEETS[id].n, `${id} bei ${t}`); seen.add(k); }
    assert.equal(seen.size, SHEETS[id].n, `${id}: nicht alle Bilder kommen dran`);
    for (const end of ["", "-klein"]) assert.ok(existsSync(new URL(`../fig/${id}${end}.webp`, import.meta.url)), id + end);
  }
  assert.equal(playerId(-1), "p00");
  assert.equal(playerId(99), "p41");
  assert.equal(moveFiles(0).length, 2 * (Object.keys(MOVES).length + 8));
});

test("Ränge: ein Punkt je Trainingstag, langsamer Abbau, Bestwert bleibt", () => {
  const on = (...d) => d.map((date, i) => ({ id: String(i), date }));
  assert.equal(L.playerLevel([], "2027-01-05").rank, 0);
  assert.equal(L.playerLevel(on("2027-01-05", "2027-01-05"), "2027-01-05").points, 1);
  const two = on("2027-01-05", "2027-01-06");
  assert.equal(L.RANKS[L.playerLevel(two, "2027-01-06").rank][0], "Bankwärmer");
  assert.equal(L.playerLevel(two, "2027-01-20").lost, 0, "14 Tage Pause kosten nichts");
  assert.equal(L.playerLevel(two, "2027-01-23").lost, 1, "nach 17 Tagen geht eins ab");
  const back = L.playerLevel(two, "2027-02-03");
  assert.deepEqual([back.points, back.lost, back.rank, back.best], [0, 2, 0, 1], "28 Tage Pause kosten zwei");
  assert.equal(L.playerLevel([...two, ...on("2027-02-03")], "2027-02-03").points, 1);
  const many = Array.from({ length: 49 }, (_, i) => ({ date: L.iso(L.addDays(L.fromIso("2027-01-04"), i * 2)) })), top = L.playerLevel(many, many.at(-1).date);
  assert.deepEqual([L.RANKS[top.rank][0], top.stars, top.next, top.lost], ["Legende", 1, 11, 0]);
});
