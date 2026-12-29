// Kleine SVG-Liniendiagramme mit Antippen für Einzelwerte.
const store = new Map();
let seq = 0;

const nice = (max) => {
  const p = 10 ** Math.floor(Math.log10(max || 1));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => max / s <= 4) || p * 10;
};
const num = (n) => String(Math.round(n * 100) / 100).replace(".", ",");

/** series: [{name, color, points:[{t: ms, v, label}]}] */
export function lineChart({ series, unit = "", min, max, ref, title }) {
  const W = 340, H = 190, L = 38, R = 16, T = 14, B = 26;
  const all = series.flatMap((s) => s.points);
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const lo = Math.min(...all.map((p) => p.v)), hi = Math.max(...all.map((p) => p.v));
  let y0 = min, y1 = max, step;
  if (y0 == null) {
    step = nice(Math.max(hi - lo, hi * 0.1, 1));
    y0 = Math.max(0, Math.floor(lo / step) * step);
    y1 = Math.ceil(hi / step) * step;
    if (y1 === y0) y1 += step;
  } else step = nice(y1 - y0);
  const x = (t) => (t1 === t0 ? (L + W - R) / 2 : L + ((t - t0) / (t1 - t0)) * (W - L - R));
  const y = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
  const fmt = (t) => new Date(t).toLocaleDateString("de-DE", { day: "numeric", month: "numeric" });
  let g = "";
  for (let v = y0; v <= y1 + 1e-9; v += step)
    g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`;
  if (ref) g += `<line x1="${L}" x2="${W - R}" y1="${y(ref.v)}" y2="${y(ref.v)}" class="ref"/><text x="${W - R}" y="${y(ref.v) - 5}" text-anchor="end">${ref.label}</text>`;
  g += `<text x="${x(t0)}" y="${H - 7}" text-anchor="${t0 === t1 ? "middle" : "start"}">${fmt(t0)}</text>`;
  if (t1 !== t0) g += `<text x="${W - R}" y="${H - 7}" text-anchor="end">${fmt(t1)}</text>`;
  for (const s of series) {
    const d = s.points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");
    g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    for (const p of s.points) g += `<circle cx="${x(p.t)}" cy="${y(p.v)}" r="4" fill="${s.color}" class="dot"/>`;
  }
  const id = "c" + ++seq;
  store.set(id, { series, x, unit, fmt, L, R, W });
  const legend = series.length > 1
    ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join("")}</div>` : "";
  return `${legend}<div class="chart" data-chart="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">${g}<line class="cross" y1="${T}" y2="${H - B}" hidden/></svg><div class="tip" hidden></div></div>`;
}

export function chartPointer(e) {
  const el = e.target.closest?.("[data-chart]");
  if (!el) return;
  const c = store.get(el.dataset.chart);
  const box = el.getBoundingClientRect();
  const px = ((e.clientX - box.left) / box.width) * c.W;
  const times = [...new Set(c.series.flatMap((s) => s.points.map((p) => p.t)))];
  const t = times.reduce((a, b) => (Math.abs(c.x(b) - px) < Math.abs(c.x(a) - px) ? b : a));
  const tip = el.querySelector(".tip"), cross = el.querySelector(".cross");
  tip.replaceChildren();
  const head = document.createElement("b");
  head.textContent = c.fmt(t);
  tip.append(head);
  for (const s of c.series) for (const p of s.points.filter((p) => p.t === t)) {
    const row = document.createElement("div");
    row.textContent = (c.series.length > 1 ? s.name + ": " : "") + (p.label || num(p.v) + c.unit);
    tip.append(row);
  }
  tip.hidden = false;
  cross.removeAttribute("hidden");
  cross.setAttribute("x1", c.x(t));
  cross.setAttribute("x2", c.x(t));
  const left = (c.x(t) / c.W) * box.width;
  tip.style.left = Math.min(Math.max(left - tip.offsetWidth / 2, 0), box.width - tip.offsetWidth) + "px";
}
