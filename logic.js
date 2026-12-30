// Reine Rechenlogik ohne Oberfläche, damit sie sich testen lässt.

export const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const fromIso = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));
/** Schlüssel des Wochenendes: der Samstag der laufenden Woche. */
export const weekendKey = (d) => iso(addDays(mondayOf(d), 5));

export function weekOf(plan, date) {
  const start = mondayOf(fromIso(plan.start));
  const days = Math.round((mondayOf(date) - start) / 864e5);
  const n = Math.floor(days / 7);
  const last = plan.weeks.length - 1;
  const index = Math.min(Math.max(n, 0), last);
  const status = n < 0 ? "before" : n > last ? "after" : "in";
  return { index, number: index + 1, status, ...plan.weeks[index] };
}

/** Tageseintrag aus dem Plan: Ausnahmen mit Datum (z. B. Ferien) gehen vor dem Wochentag. */
export const dayEntry = (plan, date) => plan.days?.[iso(date)] || plan.schedule[String(date.getDay())] || {};

/** Was steht an diesem Tag an? matches: "none" | "one" | "two" | undefined */
export function dayPlan(plan, date, matches) {
  const day = dayEntry(plan, date);
  if (!day.ask) return { session: day.session || null, also: day.also || null, ask: false };
  return {
    session: matches ? day[matches] || null : null,
    also: day.also || null,
    ask: !matches,
  };
}

/** 0 = normal, 1 = nicht steigern und keine Sprünge, 2 = 20 % weniger und keine Sprünge */
export const painLevel = (v) => (v == null || v <= 3 ? 0 : v <= 5 ? 1 : 2);

export function sessionHasPain(plan, key) {
  return plan.sessions[key].items.some((i) => i.ex && (plan.exercises[i.ex].pain || []).length);
}

/** Schmerzstufe je Stelle aus heutiger Abfrage und dem Ende der letzten Einheit mit Abfrage. */
export function siteLevels(sites, checkin, sessions) {
  const last = [...sessions].reverse().find((s) => s.end);
  const out = {};
  for (const site of sites) {
    const now = checkin ? painLevel(checkin[site]) : 0;
    const worse = checkin && checkin[site + "Worse"] ? 2 : 0;
    const before = last ? painLevel(last.end[site]) : 0;
    out[site] = Math.max(now, worse, before);
  }
  return out;
}

export const levelFor = (ex, levels) =>
  Math.max(0, ...(ex.pain || []).map((site) => levels[site] || 0));

const floorTo = (w, step) => Math.max(0, Math.floor((w + 1e-9) / step) * step);
const round2 = (n) => Math.round(n * 100) / 100;

/** Gewichtsvorschlag. Grundlage ist immer das letzte Training ohne Reduzierung. */
export function suggest(exId, ex, target, sessions, { level = 0, factor = 1 } = {}) {
  if (ex.load === "none") return { w: null, reason: "none" };
  let last = null;
  for (let i = sessions.length - 1; i >= 0 && !last; i--) {
    const e = sessions[i].entries.find((x) => x.ex === exId && x.factor === 1 && x.sets.length);
    if (e) last = { ...e, end: sessions[i].end };
  }
  const fixed = ex.auto === false;
  if (!last) return { w: ex.start ?? null, reason: fixed ? "fixed" : "first" };
  const base = last.sets[last.sets.length - 1].w;
  if (base == null) return { w: ex.start ?? null, reason: fixed ? "fixed" : "first" };
  if (fixed) return { w: base, reason: "fixed" };

  const f = Math.min(factor, level === 2 ? 0.8 : 1);
  if (f < 1) return { w: round2(floorTo(base * f, ex.step)), reason: level === 2 ? "pain" : "light", base };
  if (level === 1) return { w: base, reason: "hold", base };

  const endOk = !last.end || (ex.pain || []).every((site) => painLevel(last.end[site]) === 0);
  const hit =
    endOk &&
    last.level === 0 &&
    last.sets.length >= last.target.sets &&
    last.sets.every((s) => s.r >= last.target.hi && s.clean !== false);
  if (!hit) return { w: base, reason: "same", base };

  let w = base + ex.step;
  if (target.hi < last.target.hi && ex.measure !== "sec" && base > 0) {
    // Weniger Wiederholungen als zuletzt: passend schwerer (Epley-Formel), höchstens 10 %.
    const scaled = (base * (1 + last.target.hi / 30)) / (1 + target.hi / 30);
    w = Math.max(w, floorTo(Math.min(scaled, base * 1.1), ex.step));
  }
  return { w: round2(w), reason: "up", base };
}

/** Baut aus Einheit, Woche und Schmerzstufen die Blöcke und die Reihenfolge der Sätze. */
export function buildSession(plan, key, week, levels, sessions) {
  const def = plan.sessions[key];
  const blocks = [];
  for (const item of def.items) {
    if (item.fromWeek && week.number < item.fromWeek) continue;
    if (item.toWeek && week.number > item.toWeek) continue;
    if (item.task) {
      blocks.push({ task: item.task, seconds: item.seconds || 0, sets: 1, rest: 0 });
      continue;
    }
    let exId = item.ex;
    let swapped = false;
    if (item.fallback && levelFor(plan.exercises[exId], levels) > 0) {
      exId = item.fallback;
      swapped = true;
    }
    const ex = plan.exercises[exId];
    const level = levelFor(ex, levels);
    let { sets, lo, hi } = item;
    if (item.hsr) {
      sets = Math.min(week.sets, item.maxSets || 99);
      lo = hi = week.reps;
    }
    const target = { sets, lo, hi };
    const s = suggest(exId, ex, target, sessions, { level, factor: item.factor || 1 });
    // Ohne Vorwert wird das Gewicht frei gesucht, dann zählt es als normales Training.
    const reduced = s.reason === "pain" || s.reason === "light";
    blocks.push({
      ex: exId,
      name: ex.name,
      hint: ex.hint || "",
      measure: ex.measure || "reps",
      load: ex.load || "kg",
      unit: ex.unit || "kg",
      step: ex.step || 2.5,
      max: ex.max ?? null,
      side: !!ex.side,
      hsr: !!item.hsr,
      sets,
      lo,
      hi,
      rest: item.rest ?? 90,
      pair: !!item.pair,
      level,
      factor: reduced ? s.w / (s.base || 1) || 0.8 : 1,
      suggestion: s,
      swapped,
    });
  }
  const order = [];
  for (let b = 0; b < blocks.length; b++) {
    const next = blocks[b + 1];
    if (blocks[b].pair && next) {
      for (let s = 0; s < Math.max(blocks[b].sets, next.sets); s++) {
        if (s < blocks[b].sets) order.push([b, s]);
        if (s < next.sets) order.push([b + 1, s]);
      }
      b++;
    } else {
      for (let s = 0; s < blocks[b].sets; s++) order.push([b, s]);
    }
  }
  return { blocks, order };
}

/** Zwei Wochen in Folge schlechter? Vergleicht die Wochenschnitte der Schmerzabfrage. */
export function worsening(sites, sessions, today) {
  const monday = mondayOf(today);
  const out = [];
  for (const site of sites) {
    const avg = [0, 1, 2].map((back) => {
      const from = iso(addDays(monday, -7 * back));
      const to = iso(addDays(monday, -7 * back + 7));
      const v = sessions
        .filter((s) => s.checkin && s.date >= from && s.date < to)
        .map((s) => s.checkin[site]);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    });
    if (avg.every((v) => v != null) && avg[0] > avg[1] && avg[1] > avg[2]) out.push(site);
  }
  return out;
}

const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);

export function checkPlan(p) {
  if (!isObj(p) || p.kind !== "fynnfit-plan") return "Das ist keine Plan-Datei.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.start || "")) return "Im Plan fehlt das Startdatum.";
  if (!Array.isArray(p.weeks) || !p.weeks.length) return "Im Plan fehlen die Wochen.";
  if (!isObj(p.exercises) || !isObj(p.sessions) || !isObj(p.schedule) || !isObj(p.sites)) return "Der Plan ist unvollständig.";
  for (const w of p.weeks) if (!(w.sets > 0 && w.reps > 0)) return "Eine Woche im Plan ist unvollständig.";
  for (const [k, s] of Object.entries(p.sessions)) {
    if (!s.name || !Array.isArray(s.items)) return `Einheit ${k} ist unvollständig.`;
    for (const i of s.items) {
      if (i.task) continue;
      if (!p.exercises[i.ex]) return `Unbekannte Übung in Einheit ${k}: ${i.ex}`;
      if (i.fallback && !p.exercises[i.fallback]) return `Unbekannte Ersatzübung: ${i.fallback}`;
      if (!i.hsr && !(i.sets > 0 && i.hi > 0)) return `Sätze fehlen bei ${i.ex} in Einheit ${k}.`;
    }
  }
  for (const d of [...Object.values(p.schedule), ...Object.values(p.days || {})]) {
    for (const k of [d.session, d.none, d.one, d.two]) if (k && !p.sessions[k]) return `Unbekannte Einheit: ${k}`;
  }
  if (p.calendar && !/^[A-Za-z0-9+/]{43}=$/.test(p.calendar.key || "")) return "Der Kalenderschlüssel im Plan ist beschädigt.";
  return null;
}

/* ---------- Ränge ---------- */
export const RANKS = [["Ballholer", 0], ["Bankwärmer", 2], ["Geheimwaffe", 5], ["Stammkraft", 10], ["Blockturm", 16], ["Angriffswaffe", 22], ["MVP", 29], ["Legende", 36]];
const TOP = RANKS.length - 1, FREE_DAYS = 10, STAR = 12;
export const rankOf = (points) => RANKS.findLastIndex(([, from]) => points >= from);
/** Nach 10 Tagen ohne Training geht jede volle Woche ein Training wieder ab. */
const decay = (days) => Math.max(0, Math.floor((days - FREE_DAYS) / 7));
/** Jeder Trainingstag zählt genau einmal, egal wie schwer er war. */
export function playerLevel(sessions, today) {
  const days = [...new Set(sessions.map((s) => s.date))].filter((d) => d <= today).sort();
  const gap = (a, b) => Math.round((fromIso(b) - fromIso(a)) / 864e5);
  let points = 0, best = 0;
  days.forEach((d, i) => { points = Math.max(0, points - (i ? decay(gap(days[i - 1], d)) : 0)) + 1; best = Math.max(best, points); });
  const lost = days.length ? Math.min(points, decay(gap(days.at(-1), today))) : 0;
  points -= lost;
  const rank = rankOf(points), stars = Math.floor(Math.max(0, points - RANKS[TOP][1]) / STAR);
  const from = rank < TOP ? RANKS[rank][1] : RANKS[TOP][1] + stars * STAR, to = rank < TOP ? RANKS[rank + 1][1] : from + STAR;
  return { points, lost, rank, stars, best: rankOf(best), next: to - points, share: (points - from) / (to - from), muscle: Math.min(1.15, points / RANKS[TOP][1]) };
}

/**
 * Tempo-Anzeige für langsame Wiederholungen. t: Sekunden seit dem Start, begin: "up" oder "down".
 * height: 0 unten, 1 oben. move: 0 Startposition, 1 Umkehrpunkt.
 */
export function tempoAt(t, begin, reps, lead = 3, half = 3) {
  const base = begin === "up" ? 0 : 1, at = (move) => ({ move, height: base ? 1 - move : move });
  if (t < lead) return { state: "lead", left: Math.ceil(lead - t), rep: 0, ...at(0) };
  const run = t - lead, rep = Math.floor(run / (2 * half));
  if (rep >= reps) return { state: "done", left: 0, rep: reps, ...at(0) };
  const c = run - rep * 2 * half, first = c < half, u = (first ? c : c - half) / half;
  return { state: "run", dir: first === (begin === "up") ? "up" : "down", left: Math.ceil(half * (1 - u)), rep: rep + 1, ...at(first ? u : 1 - u) };
}

export function mergeSessions(mine, theirs) {
  const map = new Map(theirs.map((s) => [s.id, s]));
  for (const s of mine) map.set(s.id, s);
  return [...map.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}
