// Bewegte Übungsfiguren aus fertig gerenderten Einzelbildern. Je Übung gibt es einen Bogen mit allen
// Bildern (fig/ID.webp) und ein kleines Standbild (fig/ID-klein.webp). Maße und Bildzahl stehen in sheets.js.
// Selbst gerendert mit Blender und dem Körpermodell von MakeHuman (CC0).
import { SHEETS, REV } from "./sheets.js";
import { rankOf } from "./logic.js";

/* main: kräftig rote Hauptmuskeln, help: blasser rote Helfer.
   times: Dauer der Abschnitte in Sekunden, hold: Pause am Ende, cut: Bewegung läuft nur vorwärts */
const M = (main, help, how = {}) => ({ main, help, ...how });
export const MOVES = {
  squat: M("vordere Oberschenkel und Gesäß", "innere Oberschenkel und unterer Rücken"),
  deadlift: M("Gesäß, hintere Oberschenkel und unterer Rücken", "oberer Rücken und vordere Oberschenkel"),
  mbup: M("vordere Oberschenkel und Gesäß", "Waden und Schultern", { cut: true, times: [0.5, 0.45] }),
  boxjump: M("vordere Oberschenkel, Gesäß und Waden", "hintere Oberschenkel", { cut: true, times: [0.45, 0.35, 0.6] }),
  calfstand: M("Waden", "tiefe Wadenmuskeln"),
  calfsit: M("tiefe Wadenmuskeln", "äußere Waden"),
  hold: M("vordere Oberschenkel", "", { hold: 3 }),
  nordic: M("hintere Oberschenkel", "Waden", { times: [2.2, 0.9] }),
  mbover: M("breiter Rückenmuskel und Bauch", "Trizeps, Schultern und seitlicher Bauch", { cut: true, times: [0.4, 0.4] }),
  dbbench: M("Brust", "Trizeps und vordere Schulter"),
  pullup: M("breiter Rückenmuskel", "Bizeps, oberer Rücken und hintere Schulter"),
  landmine: M("vordere Schulter", "Brust, Trizeps und Sägemuskel"),
  dbrow: M("breiter Rückenmuskel", "oberer Rücken, hintere Schulter und Bizeps"),
  extrot: M("Außenrotatoren der Schulter", "hintere Schulter und oberer Rücken"),
  chop: M("seitlicher Bauch", "gerader Bauch und breiter Rückenmuskel"),
  legpress: M("vordere Oberschenkel", "Gesäß und innere Oberschenkel"),
  hipthrust: M("Gesäß", "hintere und vordere Oberschenkel", { times: [0.5, 1.3] }),
  split: M("vordere Oberschenkel und Gesäß", "innere Oberschenkel"),
  sideplank: M("seitlicher Bauch", "gerader Bauch und Schultern", { hold: 3 }),
  incline: M("Brust, vor allem oben", "vordere Schulter und Trizeps"),
  lat: M("breiter Rückenmuskel", "Bizeps, oberer Rücken und hintere Schulter"),
  cablerow: M("breiter Rückenmuskel und oberer Rücken", "Bizeps und hintere Schulter"),
  lateral: M("Schultern", "Nacken"),
  pallof: M("seitlicher und gerader Bauch", ""),
};
/* Volleyballer unter Fortschritt: ein eigener Bogen je Punkt, p00 bis p41, damit er mit jedem Training kräftiger
   wird. Die Bewegung hängt am Rang. swing: Dauer für einmal hin und zurück ohne Pause (Ball in der Luft) */
const RANK_MOVES = [{ swing: 1.6 }, { times: [2.4, 2.4] }, { swing: 1.7 }, { swing: 1.9 }, { times: [0.7, 0.7], hold: 0.12 }, ...Array(3).fill({ cut: true, times: [0.42, 0.24, 0.4] })];
export const TOP_POINTS = 41;
export const playerId = (points) => "p" + String(Math.min(TOP_POINTS, Math.max(0, points))).padStart(2, "0");
const isPlayer = (id) => /^p\d\d$/.test(id);
const motion = (id) => (isPlayer(id) ? RANK_MOVES[rankOf(+id.slice(1))] : MOVES[id]);
export const hasMove = (id) => Object.hasOwn(MOVES, id) && Object.hasOwn(SHEETS, id);

const ease = (u) => (1 - Math.cos(Math.PI * u)) / 2;
/** Stelle in der Bewegung nach t Sekunden im normalen Vorführtempo, von 0 (Start) bis 1 (Ende) */
export function movePhase(id, t, slow) {
  const m = motion(id), seg = m.times || (slow ? [3, 3] : [1.2, 1.2]), rest = 0.55, hold = m.hold || rest;
  if (m.swing) return 1 - Math.abs(((2 * t) / m.swing) % 2 - 1);
  if (m.cut) {
    const last = seg.length - 1;
    let c = t % (seg.reduce((a, b) => a + b, 0) + 1.6) - 0.6;
    if (c < 0) return 0;
    for (let i = 0; i <= last; i++) {
      const w = c / seg[i]; // erster Abschnitt nimmt Schwung auf, der letzte läuft aus
      if (w < 1) return (i + (i === 0 ? w ** 1.6 : i === last ? 1 - (1 - w) ** 1.4 : w)) / seg.length;
      c -= seg[i];
    }
    return 1;
  }
  const c = t % (seg[0] + seg[1] + rest + hold);
  if (c < seg[0]) return ease(c / seg[0]);
  if (c < seg[0] + hold) return 1;
  if (c < seg[0] + hold + seg[1]) return 1 - ease((c - seg[0] - hold) / seg[1]);
  return 0;
}
export const frameAt = (id, u) => Math.round(Math.min(1, Math.max(0, u)) * (SHEETS[id].n - 1));
const file = (id, small) => `fig/${id}${small ? "-klein" : ""}.webp?v=${REV}`;
/** Alles, was ohne Empfang da sein soll: alle Übungen und der Volleyballer rund um den jetzigen Punktestand */
export const moveFiles = (points) => {
  const near = Array.from({ length: 10 }, (_, i) => playerId(points - 2 + i));
  return Object.keys(SHEETS).filter((id) => !isPlayer(id) || near.includes(id)).flatMap((id) => [file(id, true), file(id)]);
};

/** at: feste Stelle von 0 bis 1 statt Bewegung */
export const moveCanvas = (id, at = null) => `<canvas class="fig" data-move="${id}" ${at == null ? "" : `data-at="${at}"`} width="${SHEETS[id].w}" height="${SHEETS[id].h}" style="background-image:url(${file(id, true)})" aria-hidden="true"></canvas>`;
export const moveStill = (id) => `<img class="fig" src="${file(id, true)}" alt="" loading="lazy" decoding="async">`;

const loaded = new Map(); // zuletzt gebrauchte Bögen, höchstens zwei, damit der Speicher klein bleibt
function sheet(id) {
  let s = loaded.get(id);
  if (!s || (s.failed && Date.now() - s.failed > 4000)) {
    const img = new Image();
    s = { img, ready: false, failed: 0 };
    img.src = file(id);
    img.decode().then(() => { s.ready = true; }, () => { s.failed = Date.now(); });
    loaded.set(id, s);
    for (const k of loaded.keys()) { if (loaded.size <= 2) break; if (k !== id) loaded.delete(k); }
  }
  return s;
}
/** Zeichnet das Bild an der Stelle u. Bis der Bogen geladen ist, bleibt das kleine Standbild stehen. */
export function drawMove(canvas, u) {
  const id = canvas.dataset.move, k = frameAt(id, u), s = sheet(id);
  if (!s.ready || canvas.dataset.k === String(k)) return;
  const { w, h, cols } = SHEETS[id], g = canvas.getContext("2d");
  g.clearRect(0, 0, w, h);
  g.drawImage(s.img, (k % cols) * w, Math.floor(k / cols) * h, w, h, 0, 0, w, h);
  if (canvas.dataset.k == null) canvas.style.backgroundImage = "none";
  canvas.dataset.k = k;
}
