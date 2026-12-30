// Kalenderabgleich: lädt die verschlüsselte Datei kalender.json und legt ihre Tage über den Plan.
// Der Schlüssel steht nur im privaten Plan, nie in diesem Projekt.

import { checkPlan } from "./logic.js";

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function decrypt(key, file) {
  const k = await crypto.subtle.importKey("raw", bytes(key), "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(file.iv) }, k, bytes(file.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

/** Neuere Fassung des Plans übernehmen. Der Schlüssel bleibt der vom Gerät. Sonst null. */
export function newerPlan(plan, next) {
  if (!isObj(next) || !(next.rev > (plan.rev || 0)) || checkPlan(next)) return null;
  return { ...next, calendar: plan.calendar };
}

/** Passt der Kalender zum Plan? Unbekannte Einheiten würden sonst die App stören. */
export function checkCalendar(plan, c) {
  if (!isObj(c) || c.v !== 1 || !Array.isArray(c.changes) || !isObj(c.weekends)) return false;
  if (!Object.entries(c.weekends).every(([d, v]) => isDate(d) && ["none", "one", "two"].includes(v))) return false;
  return c.changes.every((x) => isObj(x) && typeof x.id === "string" && typeof x.text === "string" && isObj(x.days) &&
    Array.isArray(x.dates) && x.dates.length && x.dates.every(isDate) &&
    Object.entries(x.days).every(([d, e]) => isDate(d) && isObj(e) && (!e.session || plan.sessions[e.session])));
}

/** Plan mit den Kalenderänderungen. Zurückgenommene Änderungen (skip) bleiben außen vor. */
export function withCalendar(plan, cal, skip = []) {
  if (!cal) return plan;
  const days = { ...plan.days };
  for (const c of cal.changes) if (!skip.includes(c.id)) Object.assign(days, c.days);
  return { ...plan, days };
}

/** Eigene Antwort geht vor, "ask" heißt: bitte neu fragen. Sonst gilt der Kalender. */
export const weekendMatches = (own, cal, key) => (own === "ask" ? undefined : own ?? cal?.weekends[key]);

/** Änderungen, die ab heute und in den nächsten 14 Tagen wichtig sind. */
export const upcoming = (cal, today, until) => (cal?.changes || []).filter((c) => c.dates.some((d) => d >= today && d <= until));
