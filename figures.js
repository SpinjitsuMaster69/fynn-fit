// Bewegte Übungsfiguren. Jede Haltung legt Hüfte, Oberkörperneigung, Hände und Füße fest,
// Knie und Ellenbogen werden berechnet. So bleiben Arme und Beine immer gleich lang.
const T = 40, TH = 30, SH = 30, UA = 21, FA = 21;
const n1 = (v) => v.toFixed(1);

function joint(a, b, l1, l2, sign) {
  let dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 0.01;
  const ux = dx / d, uy = dy / d;
  d = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.5), l1 + l2 - 0.2);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)) * sign;
  return { mid: [a[0] + ux * x - uy * h, a[1] + uy * x + ux * h], end: [a[0] + ux * d, a[1] + uy * d] };
}
/** Glied mit unterschiedlich dicken Enden */
function limb(a, ra, b, rb) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (d <= Math.abs(ra - rb) + 0.1) return `<circle cx="${n1(a[0])}" cy="${n1(a[1])}" r="${Math.max(ra, rb)}"/>`;
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]), k = Math.acos((ra - rb) / d);
  const p = (c, r, w) => `${n1(c[0] + r * Math.cos(w))} ${n1(c[1] + r * Math.sin(w))}`;
  return `<path d="M${p(a, ra, t + k)}L${p(b, rb, t + k)}A${rb} ${rb} 0 0 0 ${p(b, rb, t - k)}L${p(a, ra, t - k)}A${ra} ${ra} 0 1 0 ${p(a, ra, t + k)}Z"/>`;
}

const line = (a, b, c = "cable") => `<line x1="${n1(a[0])}" y1="${n1(a[1])}" x2="${n1(b[0])}" y2="${n1(b[1])}" class="${c}"/>`;
const box = (x, y, w, h, c = "eq") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" class="${c}"/>`;
const pad = (p, w, h, deg = 0, c = "ld") => `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2.4}" class="${c}" transform="translate(${n1(p[0])} ${n1(p[1])}) rotate(${n1(deg)})"/>`;
const plate = (p, r) => `<circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="${r}" class="plate"/><circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="3.2" class="ld"/>`;
const ball = (p, r = 8) => `<circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="${r}" class="ld"/>`;
const bell = (p, deg = 0) => pad(p, 19, 5, deg) + [-7.5, 7.5].map((o) => { const w = (deg * Math.PI) / 180; return pad([p[0] + o * Math.cos(w), p[1] + o * Math.sin(w)], 5.5, 13, deg); }).join("");
const off = (p, x, y) => [p[0] + x, p[1] + y];

/* Haltung: h Hüfte, t Neigung in Grad (0 aufrecht, + nach rechts), a/ar Hand (absolut / ab Schulter),
   e Ellenbogen ab Schulter, f Knöchel, toe Zehen ab Knöchel. Die 2 steht für die hintere Seite. */
const stand = { h: [100, 87], t: 0, f: [100, 146] };
export const FIG = {
  squat: { poses: [{ h: [98, 88], t: 4, ar: [4, 3], f: [100, 146] }, { h: [77, 117], t: 37, ar: [4, 3], f: [100, 146] }],
    front: (j) => plate(off(j.s, -5, -3), 15) },
  deadlift: { poses: [{ h: [70, 107], t: 61, a: [105, 129], f: [98, 146] }, { h: [99, 87], t: 0, a: [105, 87], f: [98, 146] }],
    front: (j) => plate(j.w, 20) },
  mbup: { cut: true, times: [0.45, 0.45], poses: [{ h: [84, 105], t: 38, a: [116, 108], f: [100, 146] }, { h: [100, 87], t: -2, a: [105, 6], f: [100, 146] }, { h: [100, 87], t: -2, a: [105, 8], f: [100, 146], b: [107, -26] }],
    front: (j, q) => ball(q.b || off(j.w, 2, -7)) },
  boxjump: { cut: true, times: [0.4, 0.35, 0.6], poses: [{ h: [44, 110], t: 42, a: [38, 98], f: [58, 146] }, { h: [92, 62], t: 14, a: [128, 40], f: [98, 108] },
    { h: [128, 84], t: 32, a: [172, 74], f: [146, 114] }, { h: [146, 55], t: 0, ar: [3, 41], f: [146, 114] }], back: () => box(124, 118, 56, 32) },
  calfstand: { poses: [{ h: [98, 84], t: 0, ar: [9, 1], f: [98, 143], toe: [11, -8] }, { h: [101, 63], t: 0, ar: [9, 1], f: [101, 122], toe: [8, 13] }],
    back: () => box(103, 138, 34, 12), front: (j) => pad(off(j.s, 1, -9), 24, 8) + line(off(j.s, 12, -9), [150, 30 + (j.s[1] - 44) * 0.4], "bar") },
  calfsit: { poses: [{ h: [68, 108], t: 0, a: [92, 98], f: [97, 143], toe: [11, -4] }, { h: [68, 108], t: 0, a: [92, 92], f: [100, 131], toe: [8, 8] }],
    back: () => box(44, 116, 38, 8) + box(58, 124, 8, 26) + box(103, 142, 30, 8), front: (j) => pad(off(j.k, -7, -9), 24, 8) },
  hold: { hold: 3, poses: [{ h: [68, 103], t: -12, a: [66, 112], f: [100, 133] }, { h: [68, 103], t: -12, a: [66, 112], f: [114, 128], toe: [10, -6] }],
    back: () => box(46, 112, 46, 8) + pad([47, 86], 8, 54, -12, "eq") + box(62, 120, 8, 30), front: (j) => ball(off(j.f, 7, -7), 6) },
  nordic: { times: [2.2, 0.9], linear: true, poses: [{ h: [80, 116], t: 0, ar: [14, 24], f: [50, 146], toe: [-9, 2] }, { h: [96, 121], t: 32, ar: [20, 24], f: [50, 146], toe: [-9, 2] }, { h: [107, 133], t: 64, a: [152, 144], f: [50, 146], toe: [-9, 2] }],
    front: () => pad([52, 139], 18, 9, 0, "ld") },
  mbover: { cut: true, times: [0.4, 0.4], poses: [{ h: [98, 88], t: -14, ar: [-8, -24], f: [112, 146], f2: [84, 146] }, { h: [101, 88], t: 8, ar: [28, -28], f: [112, 146], f2: [84, 146] }, { h: [101, 89], t: 22, ar: [38, 12], f: [112, 146], f2: [84, 146], b: [186, 18] }],
    front: (j, q) => ball(q.b || off(j.w, 2, -6)) },
  bench: { poses: [{ h: [110, 112], t: -90, a: [74, 72], f: [138, 146] }, { h: [110, 112], t: -90, a: [80, 98], f: [138, 146] }],
    back: () => box(40, 121, 84, 7) + box(52, 128, 7, 22) + box(106, 128, 7, 22), front: (j) => plate(j.w, 14) },
  pullup: { poses: [{ h: [96, 70], t: 2, a: [104, -12], f: [86, 124], toe: [-6, 8] }, { h: [90, 37], t: 2, a: [106, -12], f: [78, 90], toe: [-6, 8] }],
    back: () => box(150, -16, 7, 166) + line([106, -12], [153, -12], "bar"), front: () => ball([106, -12], 4.5) },
  landmine: { poses: [{ h: [95, 112], t: 2, a: [112, 80], f: [62, 142], toe: [2, 6], f2: [126, 146], toe2: [11, 1], ar2: [2, 40] }, { h: [95, 112], t: 8, a: [132, 44], f: [62, 142], toe: [2, 6], f2: [126, 146], toe2: [11, 1], ar2: [2, 40] }],
    front: (j) => line([190, 147], off(j.w, -3, -4), "bar") + pad(off(j.w, 7, 9), 7, 24, Math.atan2(147 - j.w[1], 190 - j.w[0]) * 57.3) },
  row: { poses: [{ h: [68, 106], t: 52, a: [105, 122], f: [54, 146] }, { h: [68, 106], t: 52, a: [84, 100], f: [54, 146] }],
    back: () => pad([95, 103], 62, 7, -38, "eq") + box(100, 106, 7, 44) + box(84, 146, 38, 5), front: (j) => bell(j.w) },
  extrot: { poses: [{ ...stand, e: [3, 2], ar: [24, 4], ar2: [0, 41] }, { ...stand, e: [3, 2], ar: [17.8, -12.8], ar2: [0, 41] }, { ...stand, e: [3, 2], ar: [1, -19], ar2: [0, 41] }],
    back: () => box(182, 0, 7, 150), front: (j) => line([184, 50], j.w) + ball(j.w, 4.5) },
  chop: { view: "front", poses: [{ h: [102, 87], t: 4, a: [130, 24], a2: [134, 22], f: [84, 146], f2: [118, 146] }, { h: [99, 90], t: -6, a: [72, 82], a2: [76, 84], f: [84, 146], f2: [118, 146] }],
    back: () => box(182, -24, 7, 174), front: (j) => line([184, -16], j.w2) + ball(j.w2, 5) },
  legpress: { poses: [{ h: [66, 122], t: -52, a: [62, 132], f: [109, 86], toe: [-7, -9] }, { h: [66, 122], t: -52, a: [62, 132], f: [90, 104], toe: [-7, -9] }],
    back: () => pad([42, 114], 54, 8, 38, "eq") + box(52, 134, 34, 7) + line([88, 146], [168, 66], "rail"), front: (j) => pad(off(j.f, 4, -7), 7, 44, -43) + pad(off(j.f, 15, -17), 14, 26, -43) },
  hipthrust: { times: [0.5, 1.3], poses: [{ h: [90, 139], t: -46, a: [92, 130], f: [131, 146] }, { h: [102, 113], t: -90, a: [98, 104], f: [131, 146] }],
    back: () => box(30, 121, 36, 29), front: (j) => plate(off(j.h, 2, -9), 14) },
  split: { poses: [{ h: [95, 92], t: 8, ar: [2, 41], f: [116, 146], f2: [48, 113], toe2: [-10, 1] }, { h: [90, 117], t: 14, ar: [0, 41], f: [116, 146], f2: [48, 113], toe2: [-10, 1] }],
    back: () => box(28, 118, 34, 7) + box(34, 125, 6, 25) + box(52, 125, 6, 25), front: (j) => bell(j.w) },
  sideplank: { hold: 3, poses: [{ h: [97, 143], t: -63, e: [0, 20], ar: [20, 21], ar2: [14, -34], f: [157, 144], toe: [3, -9] }, { h: [99, 131], t: -77, e: [0, 22], ar: [20, 23], ar2: [6, -40], f: [157, 144], toe: [3, -9] }] },
  incline: { poses: [{ h: [96, 120], t: -55, a: [68, 57], f: [128, 146] }, { h: [96, 120], t: -55, a: [80, 86], f: [128, 146] }],
    back: () => pad([72, 113], 66, 8, 35, "eq") + box(90, 129, 28, 7) + box(98, 136, 7, 14) + box(56, 112, 7, 38), front: (j) => bell(j.w) },
  lat: { poses: [{ h: [90, 114], t: 0, a: [102, 34], f: [120, 146] }, { h: [90, 114], t: -14, a: [100, 70], f: [120, 146] }],
    back: () => box(74, 122, 34, 7) + box(87, 129, 7, 21), front: (j) => line([104, -28], off(j.w, 0, -3)) + pad(j.w, 11, 7) + pad(off(j.k, -7, -9), 20, 8, 0, "eq") },
  cablerow: { poses: [{ h: [66, 118], t: 12, a: [116, 88], f: [120, 130], toe: [3, -11] }, { h: [66, 118], t: -4, a: [84, 98], f: [120, 130], toe: [3, -11] }],
    back: () => box(42, 126, 52, 7) + box(52, 133, 7, 17) + box(127, 108, 6, 42) + box(184, 40, 7, 110), front: (j) => line([186, 96], j.w) + pad(j.w, 6, 14) },
  lateral: { view: "front", poses: [{ h: [100, 87], t: 0, a: [80, 88], a2: [120, 88], f: [90, 146], f2: [110, 146] }, { h: [100, 87], t: 0, a: [58, 74], a2: [142, 74], f: [90, 146], f2: [110, 146] }, { h: [100, 87], t: 0, a: [51, 51], a2: [149, 51], f: [90, 146], f2: [110, 146] }],
    front: (j) => bell(j.w, 90) + bell(j.w2, 90) },
  pallof: { view: "top", poses: [{ a: [100, 84] }, { a: [100, 63] }], back: () => box(4, 36, 8, 60), front: (j) => line([10, 66], j.w) + ball(j.w, 5) },
};

const mix = (a, b, u) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * u) : a + (b - a) * u);

/** Haltung zwischen zwei Schlüsselbildern, bei x = 0 bis Anzahl - 1 */
function poseAt(fig, x) {
  const i = Math.min(Math.floor(x), fig.poses.length - 2), u = x - i, a = solve(fig, fig.poses[i]), b = solve(fig, fig.poses[i + 1]);
  const out = {};
  for (const k of Object.keys(a)) out[k] = b[k] != null ? mix(a[k], b[k], u) : a[k];
  if (b.b && u > 0) out.b = mix(b.from, b.b, u);
  return out;
}
/** Rechnet Angaben "ab Schulter" in feste Punkte um, damit alle Haltungen mischbar sind. */
function solve(fig, p) {
  if (fig.view === "top") return { a: p.a };
  const w = (p.t * Math.PI) / 180, s = [p.h[0] + T * Math.sin(w), p.h[1] - T * Math.cos(w)];
  const rel = (v) => v && [s[0] + v[0], s[1] + v[1]];
  const a = p.a || rel(p.ar);
  const out = { h: p.h, t: p.t, a, a2: p.a2 || rel(p.ar2) || a, f: p.f, f2: p.f2 || p.f, toe: p.toe || [11, 1], toe2: p.toe2 || p.toe || [11, 1] };
  if (p.e) out.e = rel(p.e);
  if (p.b) { const prev = fig.poses[fig.poses.indexOf(p) - 1], q = solve(fig, prev); out.b = p.b; out.from = [q.a[0] + 2, q.a[1] - 7]; }
  return out;
}

export function drawFigure(id, x) {
  const fig = FIG[id], q = poseAt(fig, x);
  if (fig.view === "top") {
    const l = joint([80, 112], q.a, UA, FA, -1), r = joint([120, 112], q.a, UA, FA, 1), j = { w: q.a };
    return `<g>${fig.back(j, q)}</g><g class="body">${limb([80, 112], 9, [120, 112], 9)}${limb([80, 112], 6, l.mid, 4.6)}${limb(l.mid, 4.6, l.end, 3.6)}${limb([120, 112], 6, r.mid, 4.6)}${limb(r.mid, 4.6, r.end, 3.6)}</g><circle cx="100" cy="109" r="11" class="head"/><g>${fig.front(j, q)}</g>`;
  }
  const front = fig.view === "front", w = (q.t * Math.PI) / 180, up = [Math.sin(w), -Math.cos(w)], side = [Math.cos(w), Math.sin(w)];
  const s = [q.h[0] + up[0] * T, q.h[1] + up[1] * T];
  const at = (p, o) => (front ? [p[0] + side[0] * o, p[1] + side[1] * o] : p);
  const s1 = at(s, -11), s2 = at(s, 11), h1 = at(q.h, -6), h2 = at(q.h, 6);
  const arm = q.e ? { mid: q.e, end: q.a } : joint(s1, q.a, UA, FA, 1), arm2 = joint(s2, q.a2, UA, FA, front ? -1 : 1);
  const leg = joint(h1, q.f, TH, SH, front ? 1 : -1), leg2 = joint(h2, q.f2, TH, SH, -1);
  const j = { s, h: q.h, k: leg.mid, f: leg.end, w: arm.end, w2: arm2.end };
  const toe = (l, t) => limb(l.end, 3.8, front ? [l.end[0], l.end[1] + 2] : [l.end[0] + t[0], l.end[1] + t[1]], 2.8);
  const drawArm = (a, from) => limb(from, 5.4, a.mid, 4.3) + limb(a.mid, 4.3, a.end, 3.4);
  const drawLeg = (l, from, t) => limb(from, 8, l.mid, 5.6) + limb(l.mid, 5.6, l.end, 3.6) + toe(l, t);
  const head = [s[0] + up[0] * 17 + (front ? 0 : side[0] * 2), s[1] + up[1] * 17 + (front ? 0 : side[1] * 2)];
  const torso = front ? limb(s1, 6, s2, 6) + limb(s, 11.5, q.h, 9) + limb(h1, 7, h2, 7) : limb(off(s, up[0] * -4, up[1] * -4), 9.6, q.h, 8);
  return `<g>${fig.back ? fig.back(j, q) : ""}</g>
    <g class="${front ? "body" : "far"}">${drawArm(arm2, s2)}${drawLeg(leg2, h2, q.toe2)}</g>
    <g class="body">${drawLeg(leg, h1, q.toe)}${torso}${limb(s, 5, head, 4.5)}<ellipse cx="${n1(head[0])}" cy="${n1(head[1])}" rx="8" ry="9.2" transform="rotate(${n1(q.t)} ${n1(head[0])} ${n1(head[1])})"/></g>
    ${front ? "" : `<g class="arm">${drawArm(arm, s1)}</g>`}${front ? `<g class="body">${drawArm(arm, s1)}</g>` : ""}
    <g>${fig.front ? fig.front(j, q) : ""}</g>`;
}

const ease = (u) => (1 - Math.cos(Math.PI * u)) / 2;
/** Stelle in der Bewegung nach t Sekunden im normalen Vorführtempo */
export function phase(id, t, slow) {
  const fig = FIG[id], last = fig.poses.length - 1, seg = fig.times || (slow ? [3, 3] : [1.2, 1.2]), rest = 0.55, hold = fig.hold || rest;
  if (fig.cut) {
    const sum = seg.reduce((a, b) => a + b, 0);
    let c = t % (sum + 1.5) - 0.6;
    if (c < 0) return 0;
    for (let i = 0; i < seg.length; i++) { if (c < seg[i]) return i + ease(c / seg[i]); c -= seg[i]; }
    return last;
  }
  const c = t % (seg[0] + seg[1] + rest + hold);
  if (c < seg[0]) return ease(c / seg[0]) * last;
  if (c < seg[0] + hold) return last;
  if (c < seg[0] + hold + seg[1]) return (1 - ease((c - seg[0] - hold) / seg[1])) * last;
  return 0;
}
export const figureSvg = (id, cls = "") => `<svg class="fig ${cls}" viewBox="0 -36 200 196" data-fig="${id}" aria-hidden="true"><line x1="-200" x2="400" y1="${FIG[id].view === "top" ? 400 : 151.5}" y2="${FIG[id].view === "top" ? 400 : 151.5}" class="floor"/><g>${drawFigure(id, 0)}</g></svg>`;
