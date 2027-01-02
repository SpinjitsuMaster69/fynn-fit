import * as L from "./logic.js";
import { lineChart, chartPointer } from "./charts.js";
import { MOVES, hasMove, moveCanvas, moveStill, moveFiles, movePhase, drawMove, playerId } from "./moves.js";
import { GUIDE } from "./guide.js";
import * as C from "./calendar.js";

const $ = (s) => document.querySelector(s);
const app = $("#app"), tabs = $("#tabs");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const de = (n) => (n == null ? "–" : String(Math.round(n * 100) / 100).replace(".", ","));
const parse = (s) => { const n = parseFloat(String(s).replace(",", ".")); return Number.isFinite(n) ? n : null; };
const dateText = (d, o = { weekday: "long", day: "numeric", month: "long" }) => d.toLocaleDateString("de-DE", o);
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const COLORS = ["#e8455c", "#a37bff"];
// Welche Körperstellen abgefragt werden, steht im privaten Plan, nicht im Code.
const sites = () => Object.keys(plan.sites);
const siteName = (s) => esc(plan.sites[s]);
const siteValues = (o) => sites().filter((s) => o[s] != null).map((s) => `${siteName(s)} ${esc(o[s])}`).join(", ");

/* ---------- Speicher: alles bleibt auf diesem Gerät ---------- */
const read = (k, d) => { try { return JSON.parse(localStorage.getItem("ff." + k)) ?? d; } catch { return d; } };
function write(k, v) {
  try {
    if (v == null) localStorage.removeItem("ff." + k); else localStorage.setItem("ff." + k, JSON.stringify(v));
  } catch { toast("Speichern hat nicht geklappt. Ist der Speicher voll?"); }
}
let plan = read("plan", null), sessions = read("sessions", []), active = read("active", null),
  matches = read("matches", {}), meta = read("meta", {}), cal = read("cal", null), skip = read("calSkip", []);
if (cal && (!plan?.calendar || !C.checkCalendar(plan, cal))) cal = null;

const ui = { tab: "home", screen: null, checkin: null, key: null, exercise: null, overview: false, info: false, wipe: null };
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

let toastTimer;
function toast(t, ms = 3200) {
  $("#toast").textContent = t; $("#toast").classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $("#toast").classList.remove("on"), ms);
}

/* ---------- Ton und Bildschirm ---------- */
let audio, lock;
function wakeAudio() {
  try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { /* ohne Ton geht es auch */ }
}
function beep() {
  if (!audio) return;
  for (const [i, f] of [660, 660, 990].entries()) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.22;
    o.frequency.value = f; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2);
  }
}
/* Bildschirm anlassen: das ganze Training und solange die Tempo-Anzeige läuft. Nach dem Öffnen der App erlaubt iOS das
   erst direkt nach einem Tippen, und das Gerät darf jederzeit freigeben. Deshalb fragt jedes Tippen neu nach. */
let asking = false, warned = false;
const wantAwake = () => !!(active || tempo);
async function keepAwake(tapped = false) {
  if (!wantAwake()) { const old = lock; lock = null; old?.release().catch(() => {}); return; }
  if (asking || (lock && !lock.released) || document.visibilityState !== "visible") return;
  asking = true;
  try {
    lock = await navigator.wakeLock.request("screen");
  } catch {
    lock = null;
    if (tapped && !warned) { warned = true; toast("Der Bildschirm lässt sich gerade nicht anlassen. Stell in den iPhone-Einstellungen die „Automatische Sperre“ höher.", 8000); }
  }
  asking = false;
  if (!wantAwake()) keepAwake(); // Training wurde währenddessen beendet
}
document.addEventListener("visibilitychange", () => keepAwake());

/* ---------- Bausteine ---------- */
const btn = (act, text, cls = "", arg = "") => `<button type="button" class="btn ${cls}" data-act="${act}" data-arg="${esc(arg)}">${text}</button>`;
const link = (act, text, arg = "") => `<button type="button" class="link" data-act="${act}" data-arg="${esc(arg)}">${text}</button>`;
const repsText = (b) => {
  const r = b.lo === b.hi ? `${b.hi}` : `${b.lo}–${b.hi}`;
  return `${b.sets} × ${r}${b.measure === "sec" ? " s" : ""}${b.side ? " je Seite" : ""}`;
};
const weightText = (b, w) => (b.load === "none" ? "" : b.load === "extra" && !w ? "Körpergewicht" : `${b.load === "extra" ? "+" : ""}${de(w)} ${b.unit || "kg"}`);
const setText = (e, s) => `${e.load === "none" || s.w == null ? "" : weightText(e, s.w) + " × "}${s.r}${e.measure === "sec" ? " s" : ""}`;

function scale(name, value) {
  return `<div class="scale" role="group" aria-label="Schmerz ${siteName(name)}">${Array.from({ length: 11 }, (_, i) => {
    const cls = value === i ? "sel" + (i > 5 ? " high" : i > 3 ? " mid" : "") : "";
    return `<button type="button" data-act="pain" data-arg="${name}:${i}" class="${cls}" aria-pressed="${value === i}">${i}</button>`;
  }).join("")}</div>`;
}
const doctor = () => esc(plan.warning || "Bei starken oder plötzlichen Beschwerden: Training beenden und zum Arzt.");

/* ---------- Ansichten ---------- */
function setupView() {
  const paste = `<h2>Plan einfügen</h2><p class="soft small">Alternativ den Inhalt der Plan-Datei kopieren und hier einsetzen.</p>
    <textarea id="paste" aria-label="Inhalt der Plan-Datei" autocapitalize="off" spellcheck="false"></textarea><div style="height:10px"></div>${btn("paste", "Eingefügten Plan übernehmen", "alt")}`;
  if (!standalone && !ui.browserOk)
    return `<div class="setup"><img src="icons/volley-180.png" alt=""><h1>Fynn Fitnesstracker</h1>
      <p class="soft" style="margin-top:12px">Leg die App zuerst auf deinen Home-Bildschirm. Deine Daten gehören zu dem Ort, an dem du sie einträgst: Browser und App teilen sie nicht.</p>
      <ol><li>Diese Seite in Safari öffnen</li><li>Auf das Teilen-Symbol tippen</li><li>„Zum Home-Bildschirm“ wählen und „Als Web-App öffnen“ eingeschaltet lassen</li><li>Die App über das neue Icon starten</li></ol>
      ${btn("browserOk", "Trotzdem im Browser nutzen", "alt")}</div>`;
  return `<div class="setup"><img src="icons/volley-180.png" alt=""><h1>Trainingsplan laden</h1>
    <p class="soft" style="margin:12px 0 20px">Wähle deine Plan-Datei oder eine Sicherung. Beides bleibt auf diesem Gerät.</p>${btn("file", "Datei auswählen")}${paste}</div>`;
}

function homeView() {
  const now = new Date(), today = L.iso(now), week = L.weekOf(plan, now);
  const view = C.withCalendar(plan, cal, skip), wk = L.weekendKey(now), games = C.weekendMatches(matches[wk], cal, wk);
  const entry = L.dayEntry(view, now), d = L.dayPlan(view, now, games);
  const done = sessions.filter((s) => s.date === today);
  const head = `<p class="soft">${esc(dateText(now))}</p>`;
  const phase = week.status === "before"
    ? `Der Plan startet am ${dateText(L.fromIso(plan.start), { day: "numeric", month: "long" })}`
    : week.status === "after" ? "Die 12 Wochen sind geschafft. Zeit für einen neuen Plan." : `Woche ${week.number} von ${plan.weeks.length}, HSR ${week.sets} × ${week.reps}`;
  const bar = `<p class="small" style="margin-top:4px">${phase}</p><div class="weeks" aria-hidden="true">${plan.weeks.map((_, i) =>
    `<i class="${week.status === "after" || (week.status === "in" && i < week.index) ? "past" : week.status === "in" && i === week.index ? "now" : ""}"></i>`).join("")}</div>`;

  let main;
  if (done.length) {
    main = `<div class="card today"><p class="soft">Heute erledigt</p><h1>${esc(done.at(-1).name)}</h1><p class="soft">${done.at(-1).minutes} Minuten${d.also ? `, später noch ${esc(d.also)}` : ""}</p></div>`;
  } else if (d.ask) {
    main = `<div class="card today"><p class="soft">Bevor es losgeht</p><h1>Spielst du am Wochenende?</h1>
      <div class="choice">${btn("match", "Kein Spiel", "alt", "none")}${btn("match", "Ein Spieltag", "alt", "one")}${btn("match", "Samstag und Sonntag", "alt", "two")}</div></div>`;
  } else if (d.session) {
    main = unitCard(d.session, week, d.also);
  } else {
    const why = games && entry.ask ? (games === "two" ? "Zwei Spieltage am Wochenende, deshalb kein Gym." : "Spielwochenende, deshalb kein Gym.") : esc(entry.note || "Erholung gehört zum Plan.");
    main = `<div class="card today"><p class="soft">Heute</p><h1>${d.also ? esc(d.also) : "Kein Gym"}</h1><p class="soft">${d.also ? "Heute steht kein Gym an." : why}</p></div>`;
  }
  const fromCal = games && !matches[wk] ? `<p class="soft small">Laut Kalender: ${{ none: "kein Spiel", one: "ein Spieltag", two: "zwei Spieltage" }[games]} am Wochenende.</p>` : "";
  const changeMatch = games && entry.ask && !done.length ? fromCal + link("matchReset", "Spielwochenende ändern") : "";

  const bad = L.worsening(sites(), sessions, now);
  const warn = bad.length ? `<div class="note"><b>${bad.map(siteName).join(" und ")}: zwei Wochen in Folge schlechter.</b><br>Passt das Training an und lass es vom Physio oder Arzt anschauen.</div>` : "";
  const since = sessions.filter((s) => s.id > (meta.backup || "")).length;
  const remind = since >= 6 ? `<div class="note v">${since} Einheiten sind noch nicht gesichert. ${link("tab", "Jetzt sichern", "more")}</div>` : "";

  const news = meta.news ? `<div class="note v"><b>Neu im Plan:</b> ${esc(meta.news)} ${link("newsOk", "Verstanden")}</div>` : "";

  const mon = L.mondayOf(now);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = L.addDays(mon, i), key = L.iso(day), ok = sessions.some((s) => s.date === key);
    const p = L.dayPlan(view, day, games);
    const label = ok ? "fertig" : p.ask ? "offen" : p.session ? "Gym" : p.also ? esc(L.dayEntry(view, day).short || "Sport") : "frei";
    return `<div class="${key === today ? "on " : ""}${ok ? "ok" : ""}">${dateText(day, { weekday: "short" })}<b>${ok ? "✓" : p.session && !p.ask ? esc(p.session) : day.getDate()}</b>${label}</div>`;
  }).join("");
  return `${head}${bar}${warn}${news}${main}${changeMatch}${calendarNotes(now)}${remind}<h2>Diese Woche</h2><div class="days">${days}</div>
    <h2>Andere Einheit</h2><div class="card list">${unitList()}</div>`;
}

function calendarNotes(now) {
  const list = C.upcoming(cal, L.iso(now), L.iso(L.addDays(now, 14)));
  return list.map((c) => {
    const off = skip.includes(c.id);
    return `<div class="note v"><b>${off ? "Zurückgenommen" : "Wegen deines Kalenders geändert"}</b><br>${esc(c.text)}<br>${link("calToggle", off ? "Doch übernehmen" : "Zurücknehmen", c.id)}</div>`;
  }).join("");
}

function unitCard(key, week, also) {
  const def = plan.sessions[key];
  const { blocks } = L.buildSession(plan, key, week, {}, sessions);
  return `<div class="card today"><p class="soft">Heute, Einheit ${esc(key)}</p><h1>${esc(def.name)}</h1><p class="soft">${esc(def.focus)}, etwa ${esc(def.minutes)} Minuten${also ? `. Danach ${esc(also)}` : ""}</p>
    <div style="height:16px"></div>${btn("begin", "Training starten", "", key)}
    <ol>${blocks.filter((b) => b.ex).map((b) => `<li><span>${esc(b.name)}</span><span>${repsText(b)}</span></li>`).join("")}</ol></div>`;
}
const unitList = () => Object.entries(plan.sessions).map(([k, s]) => {
  const last = [...sessions].reverse().find((x) => x.key === k);
  return `<button type="button" data-act="begin" data-arg="${esc(k)}"><span><b>${esc(k)}</b>&ensp;${esc(s.name)}</span><span class="soft small">${last ? dateText(L.fromIso(last.date), { day: "numeric", month: "numeric" }) : "noch nie"}</span></button>`;
}).join("");

function checkinView() {
  const c = ui.checkin, hasLast = sessions.some((s) => s.end);
  const lv = L.siteLevels(sites(), c, sessions);
  const top = Math.max(...Object.values(lv));
  const part = (s) => `<div class="card"><b>${siteName(s)}</b><p class="soft small">0 ist kein Schmerz, 10 der stärkste.</p>${scale(s, c[s])}
    ${hasLast ? `<button type="button" class="toggle" data-act="worse" data-arg="${s}Worse" aria-pressed="${!!c[s + "Worse"]}">Am Morgen nach dem letzten Training schlimmer</button>` : ""}</div>`;
  const ready = sites().every((s) => c[s] != null);
  const msg = !ready ? "" : top === 2
    ? `<div class="note"><b>Heute 20 % weniger Gewicht auf der betroffenen Stelle, keine Sprünge.</b><br>Wird es beim Aufwärmen nicht besser, lass diese Übungen weg. ${doctor()}</div>`
    : top === 1 ? `<div class="note"><b>Heute keine Steigerung auf der betroffenen Stelle, keine Sprünge.</b></div>` : "";
  return `<p class="soft">${esc(plan.sessions[ui.key].name)}</p><h1>Wie fühlt es sich heute an?</h1><div style="height:16px"></div>${sites().map(part).join("")}${msg}
    <div class="push">${ready ? btn("start", "Los geht’s") : `<p class="soft">Tippe überall einen Wert an.</p>`}${btn("cancel", "Zurück", "alt")}</div>`;
}

/* ---------- Laufendes Training ---------- */
const cur = () => active.order[active.pos];
const doneKey = (b, s) => `${b}-${s}`;
function defaults(bi) {
  const b = active.blocks[bi];
  let w = b.suggestion.w;
  for (let s = 0; s < b.sets; s++) { const d = active.done[doneKey(bi, s)]; if (d) w = d.w; }
  return { w, r: b.hi, clean: true };
}
function loadInput() {
  const [b, s] = cur();
  if (active.blocks[b].task) { active.input = null; return; }
  active.input = { ...(active.done[doneKey(b, s)] || defaults(b)) };
}
const REASON = {
  first: "Erstes Mal: leicht anfangen und das passende Gewicht finden.",
  up: "Letztes Mal alles geschafft, deshalb etwas mehr.",
  same: "Gleiches Gewicht wie letztes Mal.",
  hold: "Wegen Schmerz heute keine Steigerung.",
  pain: "Wegen Schmerz 20 % leichter.",
  light: "Vor dem Spieltag 20 % leichter.",
};
function lastEntry(ex) {
  for (let i = sessions.length - 1; i >= 0; i--) {
    const e = sessions[i].entries.find((x) => x.ex === ex && x.sets.length);
    if (e) return { ...e, date: sessions[i].date };
  }
}
const barView = () => `<div class="bar" aria-hidden="true">${active.order.map(([b, s], i) => `<i class="${i === active.pos ? "c" : active.done[doneKey(b, s)] ? "d" : ""}"></i>`).join("")}</div>`;

function liveView() {
  if (active.finish) return endView();
  if (ui.overview) return overviewView();
  if (ui.info) return infoView();
  if (tempo) return tempoView();
  if (active.rest) return restView();
  const [bi, si] = cur(), b = active.blocks[bi];
  const top = `<div class="row between"><span class="soft">${esc(active.name)}</span>${link("overview", "Übersicht")}</div>${barView()}`;
  if (b.task) {
    return `${top}<p class="soft">Aufwärmen</p><h1>${esc(b.task)}</h1>
      ${b.seconds ? `<div class="rest"><div class="clock" id="taskClock"></div>${btn("timer", "", "alt", b.seconds)}</div>` : ""}
      <div class="push">${btn("log", "Fertig")}</div>`;
  }
  const i = active.input, last = lastEntry(b.ex), sec = b.measure === "sec";
  const why = b.swapped ? "Heute statt der Sprünge, wegen Schmerz." : (b.level && b.suggestion.reason === "first" ? "Erstes Mal und Schmerz: heute besonders leicht bleiben." : REASON[b.suggestion.reason]) || "";
  const chips = Array.from({ length: b.sets }, (_, s) => {
    const d = active.done[doneKey(bi, s)];
    return `<button type="button" data-act="goto" data-arg="${bi}-${s}" class="${d ? "d" : ""} ${s === si ? "c" : ""}" aria-label="Satz ${s + 1}">${d ? esc(setText(b, d).replace("Körpergewicht × ", "")) : "Satz " + (s + 1)}</button>`;
  }).join("");
  const stepper = (f, label, val, step) => `<div class="step"><button type="button" data-act="bump" data-arg="${f}:${-step}" aria-label="${label} weniger">−</button>
    <label>${label}<input id="in-${f}" data-field="${f}" inputmode="decimal" enterkeyhint="done" value="${val == null ? "" : de(val)}" placeholder="–" autocomplete="off"></label>
    <button type="button" data-act="bump" data-arg="${f}:${step}" aria-label="${label} mehr">+</button></div>`;
  return `${top}<h1>${esc(b.name)}</h1><div class="ex"><div><p class="target">${repsText(b)}${b.hsr ? ", langsam 3-3" : ""}</p>
    <p class="soft small" style="margin-top:6px">${esc(b.hint)}</p></div>${figureBtn(b)}</div>
    <div class="chips">${chips}</div>
    ${last ? `<p class="soft small">Zuletzt am ${dateText(L.fromIso(last.date), { day: "numeric", month: "numeric" })}: ${last.sets.map((s) => setText(last, s)).join(", ")}</p>` : ""}
    ${why ? `<p class="small" style="margin-top:4px">${why}</p>` : ""}
    ${b.load === "none" ? "" : stepper("w", b.load === "extra" ? "Zusatzgewicht in kg" : b.unit === "cm" ? "Höhe in cm" : "Gewicht in kg", i.w, b.step)}
    ${stepper("r", sec ? "Sekunden" : "Wiederholungen" + (b.side ? " je Seite" : ""), i.r, sec ? 5 : 1)}
    ${sec ? `<div style="height:10px"></div>${btn("timer", "", "alt", b.hi)}` : ""}
    ${b.hsr ? `<div style="height:10px"></div>${btn("tempo", "Tempo-Anzeige starten", "alt")}<button type="button" class="toggle" data-act="clean" aria-pressed="${i.clean !== false}">Tempo sauber gehalten</button>` : ""}
    <div class="push fix">${btn("log", active.done[doneKey(bi, si)] ? "Satz ändern" : "Satz fertig")}</div>`;
}

const figureBtn = (b) => (known(b.ex)
  ? `<button type="button" class="figbtn" data-act="info" aria-label="So geht ${esc(b.name)}">${moveCanvas(b.ex)}<span>So geht’s</span></button>` : "");

function infoView() {
  const b = active.blocks[cur()[0]];
  return guideView(b.ex, b.name, btn("info", active.rest ? "Zurück zur Pause" : "Zurück zum Satz"));
}
function guideView(ex, name, buttons) {
  const [how, mind] = GUIDE[ex], ul = (l) => `<ul class="points">${l.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  const { main, help } = MOVES[ex];
  return `<h1>${esc(name)}</h1><div class="figbig">${moveCanvas(ex)}<div class="ends"><figure>${moveCanvas(ex, 0)}<figcaption>Start</figcaption></figure><figure>${moveCanvas(ex, 1)}<figcaption>Ende</figcaption></figure></div></div>
    <p class="muscles"><span><i></i>${main[0].toUpperCase() + main.slice(1)}</span>${help ? `<span><i class="help"></i>Hilft mit: ${help}</span>` : ""}</p>
    <h2>So geht’s</h2>${ul(how)}<h2>Darauf achten</h2>${ul(mind)}
    <div class="push fix">${buttons}</div>`;
}

/* ---------- Übungen ansehen, ohne ein Training zu starten ---------- */
const known = (ex) => hasMove(ex) && Object.hasOwn(GUIDE, ex);
const isSlow = (ex) => Object.values(plan.sessions).some((s) => s.items.some((i) => i.ex === ex && i.hsr));
function lookView() {
  if (tempo) return tempoView();
  if (ui.look !== "list") return guideView(ui.look, plan.exercises[ui.look].name,
    `${isSlow(ui.look) ? btn("tempoTry", "Tempo ausprobieren", "alt") : ""}${btn("look", "Zurück zur Liste", "", "list")}`);
  const list = Object.entries(plan.exercises).filter(([ex]) => known(ex)).sort((a, b) => a[1].name.localeCompare(b[1].name, "de"));
  return `<h1>Übungen</h1><p class="soft" style="margin:8px 0 16px">Nur zum Ansehen, es wird nichts gespeichert.</p>
    <div class="card list look">${list.map(([ex, e]) => `<button type="button" data-act="look" data-arg="${esc(ex)}"><span class="thumb">${moveStill(ex)}</span><span>${esc(e.name)}</span></button>`).join("")}</div>
    <div class="push fix">${btn("cancel", "Zurück")}</div>`;
}

/* ---------- Tempo-Anzeige ---------- */
let tempo = null; // { ex, name, info, start, begin, reps, end }
const startTempo = (o) => { tempo = { start: Date.now(), begin: plan.exercises[o.ex]?.begin || (o.ex.startsWith("calf") ? "up" : "down"), ...o }; };
const PX = 44, BALL = 110, LEAD = 3, HALF = 3;
const curveY = (h) => 128 - h * 106;
function tempoView() {
  const base = tempo.begin === "up" ? 0 : 1;
  const X = (t) => t * PX, segs = [];
  for (let i = 0; i < tempo.reps * 2; i++) {
    const from = i % 2 ? 1 - base : base, t = LEAD + i * HALF;
    segs.push(`<line x1="${X(t)}" y1="${curveY(from)}" x2="${X(t + HALF)}" y2="${curveY(1 - from)}" class="${from ? "down" : "up"}"/>`);
  }
  const end = X(LEAD + tempo.reps * 2 * HALF);
  return `<div class="row between"><span class="soft">${esc(tempo.name)}</span><span class="soft">${tempo.info}</span></div>
    <div class="pace"><p class="word" id="word"></p><p class="count" id="count"></p>
    <svg class="curve" viewBox="0 0 360 150" aria-hidden="true"><g id="wave"><line x1="-200" y1="${curveY(base)}" x2="${X(LEAD)}" y2="${curveY(base)}" class="flat"/>${segs.join("")}<line x1="${end}" y1="${curveY(base)}" x2="${end + 400}" y2="${curveY(base)}" class="flat"/></g>
      <rect x="0" y="0" width="${BALL}" height="150" class="past"/><circle id="paceBall" cx="${BALL}" r="13"/></svg>
    <p class="target" id="paceRep"></p>${hasMove(tempo.ex) ? `<div class="figpace">${moveCanvas(tempo.ex)}</div>` : ""}</div>
    <div class="push">${btn("tempo", "Stopp", "alt")}</div>`;
}
const put = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
function drawTempo() {
  const t = (Date.now() - tempo.start) / 1000, p = L.tempoAt(t, tempo.begin, tempo.reps, LEAD, HALF);
  const word = p.state === "lead" ? "Bereit" : p.state === "done" ? "Fertig" : p.dir === "up" ? "Hoch" : "Runter";
  put($("#word"), word); $("#word").className = "word " + (p.state === "run" ? p.dir : "");
  put($("#count"), p.left ? String(p.left) : "✓");
  put($("#paceRep"), p.state !== "run" ? `${tempo.reps} Wiederholungen` : `Wiederholung ${p.rep} von ${tempo.reps}`);
  put($('[data-act="tempo"]'), p.state === "done" ? tempo.end : "Stopp");
  $("#wave").setAttribute("transform", `translate(${(BALL - Math.min(t, LEAD + tempo.reps * 2 * HALF + 2) * PX).toFixed(1)} 0)`);
  $("#paceBall").setAttribute("cy", curveY(p.height).toFixed(1));
  return p.move;
}

/* Figuren bewegen: im Tempo der Anzeige oder im Vorführtempo der Übung */
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let lastFrame = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - lastFrame < 30 && !document.querySelector("canvas[data-move]:not([data-k])")) return; // neue Figuren sofort zeichnen
  lastFrame = now;
  const move = tempo && $("#wave") ? drawTempo() : null;
  const flip = Math.floor(now / 2000) % 2;
  for (const c of document.querySelectorAll("canvas[data-move]")) {
    const id = c.dataset.move, slow = active ? !!active.blocks[cur()[0]].hsr : ui.screen === "look" && isSlow(id);
    drawMove(c, c.dataset.at != null ? +c.dataset.at : move != null ? move : calm.matches ? flip : movePhase(id, now / 1000, slow));
  }
}
requestAnimationFrame(frame);

function restView() {
  const [bi, si] = cur(), b = active.blocks[bi];
  const next = b.task ? esc(b.task) : `${esc(b.name)}, Satz ${si + 1} von ${b.sets}`;
  const w = b.task ? "" : active.input?.w;
  return `<div class="row between"><span class="soft">${esc(active.name)}</span>${link("overview", "Übersicht")}</div>${barView()}
    <div class="rest ${!b.task && si === 0 ? "withfig" : ""}"><p class="soft">Pause</p><div class="clock" id="clock"></div><div class="track"><i id="track"></i></div>
    <p class="soft">Als Nächstes</p><p style="font-size:21px;font-weight:600;margin-top:2px">${next}</p>${b.task || b.load === "none" || w == null ? "" : `<p class="target">${weightText(b, w)}</p>`}${!b.task && si === 0 ? figureBtn(b) : ""}</div>
    <div class="push"><div class="adj">${btn("restAdd", "− 15 s", "alt", "-15")}${btn("restAdd", "+ 15 s", "alt", "15")}</div><div style="height:10px"></div>${btn("restEnd", "Weiter")}</div>`;
}

function overviewView() {
  const rows = active.blocks.map((b, bi) => {
    const n = Array.from({ length: b.sets }, (_, s) => active.done[doneKey(bi, s)]).filter(Boolean).length;
    return `<button type="button" data-act="jump" data-arg="${bi}"><span>${esc(b.task || b.name)}</span><span class="soft small">${n >= b.sets ? "✓ fertig" : b.task ? "offen" : `${n} von ${b.sets}`}</span></button>`;
  }).join("");
  const any = active.order.some(([b, s]) => active.blocks[b].ex && active.done[doneKey(b, s)]);
  return `<h1>Übersicht</h1><p class="soft" style="margin:8px 0 16px">Gerät besetzt? Tippe eine andere Übung an.</p><div class="card list">${rows}</div>
    <div class="push">${btn("overview", "Zurück zum Training")}${any ? btn("finish", "Training beenden", "alt") : ""}
    ${ui.wipe === "active" ? btn("discard", "Wirklich verwerfen? Alle Sätze gehen verloren.", "alt") : `<div style="text-align:center">${link("askWipe", "Training verwerfen", "active")}</div>`}</div>`;
}

function endView() {
  const e = active.end, legs = active.pain;
  const ready = !legs || sites().every((s) => e[s] != null);
  const sets = Object.keys(active.done).filter((k) => active.blocks[k.split("-")[0]].ex).length;
  return `<p class="soft">${esc(active.name)}</p><h1>Geschafft</h1><p class="target">${minutes()} Minuten, ${sets} Sätze</p>
    ${legs ? `<h2>Schmerz während des Trainings</h2>${sites().map((s) => `<div class="card"><b>${siteName(s)}</b>${scale(s, e[s])}</div>`).join("")}` : ""}
    ${legs && sites().some((s) => L.painLevel(e[s]) === 2) ? `<div class="note">Nächstes Mal plant die App 20 % weniger und keine Sprünge. ${doctor()}</div>` : ""}
    <h2>Notiz</h2><textarea id="note" aria-label="Notiz" placeholder="Was lief gut, was hat gestört?">${esc(active.note)}</textarea>
    <div class="push">${ready ? btn("save", "Training speichern") : `<p class="soft">Tippe überall einen Wert an.</p>`}${btn("resume", "Doch noch weitermachen", "alt")}</div>`;
}
const minutes = () => Math.max(1, Math.round(((active.ended || Date.now()) - active.started) / 6e4));

/* ---------- Rang ---------- */
const plural = (n) => `${n} ${n === 1 ? "Training" : "Trainings"}`;
const rankName = (p) => L.RANKS[p.rank][0] + (p.stars ? ` <span>${p.stars > 5 ? `★ × ${p.stars}` : "★".repeat(p.stars)}</span>` : "");
const rankTrack = (p) => `<div class="track" aria-hidden="true"><i style="width:${Math.max(3, p.share * 100).toFixed(0)}%"></i></div>
  <p>Noch ${plural(p.next)} bis ${p.rank < L.RANKS.length - 1 ? L.RANKS[p.rank + 1][0] : "zum nächsten Stern"}</p>`;
function rankCard() {
  const p = L.playerLevel(sessions, L.iso(new Date()));
  return `<div class="card rank">${moveCanvas(playerId(p.points))}<p class="name">${rankName(p)}</p>${rankTrack(p)}
    ${p.lost ? `<p class="soft small" style="margin-top:6px">In der Pause ${p.lost === 1 ? "ist" : "sind"} ${plural(p.lost)} abgebaut worden. Mit dem nächsten geht es wieder aufwärts.</p>` : ""}
    ${p.best > p.rank ? `<p class="soft small" style="margin-top:6px">Dein Bestwert: ${L.RANKS[p.best][0]}</p>` : ""}
    <details><summary>Alle Ränge</summary><ul class="ranks">${L.RANKS.map(([n, from], i) => `<li class="${i === p.rank ? "now" : i > p.rank ? "soft" : ""}"><span>${n}</span><span>${from ? "ab " + plural(from) : "Start"}</span></li>`).join("")}</ul>
    <p class="soft small" style="padding-bottom:12px">Jeder Trainingstag zählt gleich viel, auch ein leichter. Nach 10 Tagen ohne Gym geht pro Woche ein Training wieder ab.</p></details></div>`;
}
function rankView() {
  const p = L.playerLevel(sessions, L.iso(new Date()));
  return `<div class="rankup"><p class="soft">${ui.rankUp ? "Neuer Rang" : "Wieder ein Stück stärker"}</p><p class="name">${rankName(p)}</p>${moveCanvas(playerId(p.points))}${rankTrack(p)}</div>
    <div class="push">${btn("cancel", "Weiter")}</div>`;
}

/* ---------- Fortschritt ---------- */
function statsView() {
  if (!sessions.length) return `<h1 style="margin-bottom:18px">Fortschritt</h1>${rankCard()}<p class="soft" style="margin-top:16px">Nach deinem ersten Training siehst du hier Gewichte, Schmerzverlauf und alle Einheiten.</p>`;
  const used = new Map();
  for (const s of sessions) for (const e of s.entries) if (e.load !== "none" && e.sets.some((x) => x.w != null)) used.set(e.ex, e.name);
  if (!used.has(ui.exercise)) ui.exercise = [...used.keys()].find((k) => k !== "hold") || [...used.keys()][0];
  let chart = "";
  if (used.size) {
    const rows = sessions.flatMap((s) => s.entries.filter((e) => e.ex === ui.exercise && e.sets.some((x) => x.w != null)).map((e) => ({ s, e, top: Math.max(...e.sets.map((x) => x.w ?? 0)) })));
    const u = rows[0].e.unit || "kg";
    const points = rows.map(({ s, e, top }) => ({ t: L.fromIso(s.date).getTime(), v: top, label: `${de(top)} ${u}, ${e.sets.map((x) => x.r).join("/")}${e.factor < 1 ? " (leichter)" : ""}` }));
    const first = points[0].v, last = points.at(-1).v;
    chart = `<label class="soft small" for="ex">Übung</label><select id="ex">${[...used].map(([k, n]) => `<option value="${esc(k)}" ${k === ui.exercise ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
      <p class="target" style="margin:16px 0 10px">${de(last)} ${u}${points.length > 1 ? `<span class="soft" style="font-size:20px">&ensp;${last - first >= 0 ? "+" : "−"}${de(Math.abs(last - first))} ${u} seit dem ersten Mal</span>` : ""}</p>
      <p class="soft small">Schwerster Satz je Training. Tippe ins Diagramm für Einzelwerte.</p>
      ${lineChart({ series: [{ name: "Gewicht", color: COLORS[0], points }], unit: " " + u, title: "Schwerster Satz je Training" })}`;
  }
  const pains = sessions.filter((s) => s.checkin);
  const pain = pains.length ? `<h2>Schmerz vor dem Training</h2><div class="card">${lineChart({
    series: sites().slice(0, 2).map((k, i) => ({ name: siteName(k), color: COLORS[i], points: pains.map((s) => ({ t: L.fromIso(s.date).getTime(), v: s.checkin[k] })) })),
    min: 0, max: 10, ref: { v: 3, label: "bis 3 normal steigern" }, title: "Schmerz vor dem Training, 0 bis 10" })}</div>` : "";
  const list = [...sessions].reverse().map((s) => `<details><summary><span><b>${esc(s.key)}</b>&ensp;${esc(s.name)}</span><span class="soft small">${dateText(L.fromIso(s.date), { day: "numeric", month: "numeric", year: "2-digit" })}</span></summary>
    <table class="tbl">${s.entries.map((e) => `<tr><td>${esc(e.name)}</td><td>${e.sets.map((x) => esc(setText(e, x))).join("<br>")}</td></tr>`).join("")}</table>
    <p class="soft small" style="margin-top:10px">${s.minutes} Minuten${s.checkin ? `. Schmerz vorher: ${siteValues(s.checkin)}` : ""}${s.end ? `. Währenddessen: ${siteValues(s.end)}` : ""}</p>
    ${s.note ? `<p class="small">${esc(s.note)}</p>` : ""}
    ${ui.wipe === s.id ? btn("wipe", "Wirklich löschen? Das geht nicht rückgängig.", "alt", s.id) : link("askWipe", "Einheit löschen", s.id)}</details>`).join("");
  return `<h1 style="margin-bottom:18px">Fortschritt</h1>${rankCard()}${chart ? `<div class="card">${chart}</div>` : ""}${pain}<h2>Alle Einheiten</h2><div class="card" style="padding-block:4px">${list}</div>`;
}

function moreView() {
  const last = meta.backup ? dateText(new Date(meta.backup), { day: "numeric", month: "long" }) : null;
  return `<h1>Sichern</h1><div class="card" style="margin-top:16px"><p>${sessions.length} Einheiten liegen nur auf diesem iPhone. Löschst du die App, sind sie weg.</p>
    <p class="soft small">${last ? `Letzte Sicherung: ${last}.` : "Noch keine Sicherung."} Speichere die Datei zum Beispiel in OneDrive.</p><div style="height:14px"></div>${btn("export", "Sicherung speichern")}${btn("file", "Plan oder Sicherung laden", "alt")}</div>
    <h2>Übungen</h2><div class="card"><p>Figur, Ablauf und Tempo zu jeder Übung, ohne ein Training zu starten.</p><div style="height:14px"></div>${btn("look", "Übungen ansehen", "alt", "list")}</div>
    <h2>So denkt die App mit</h2><div class="card small">
    <p>Schaffst du in allen Sätzen die obere Wiederholungszahl, schlägt sie nächstes Mal mehr Gewicht vor. Bei HSR zählt auch das saubere Tempo.</p>
    <p><b>Schmerz 0 bis 3:</b> normal weiter.</p><p><b>4 bis 5:</b> keine Steigerung, keine Sprünge.</p><p><b>Über 5 oder am nächsten Morgen schlimmer:</b> 20 % weniger, keine Sprünge.</p>
    <p>${doctor()}</p><p class="soft">Die App ersetzt keinen Arzt oder Physio.</p></div>
    <h2>Gut zu wissen</h2><div class="card small"><p>Der Pausenton kommt nur, wenn die App offen ist und das iPhone nicht stumm geschaltet ist. Die Uhr läuft auch weiter, wenn du kurz die App wechselst.</p>
    <p class="soft">Plan: ${esc(plan.title)}, Start ${dateText(L.fromIso(plan.start), { day: "numeric", month: "long", year: "numeric" })}</p></div>`;
}

/* ---------- Zeichnen ---------- */
function render(keep) {
  const y = scrollY;
  const live = plan && (active || ui.screen);
  app.className = live ? "live" : "";
  app.innerHTML = !plan ? setupView() : active ? liveView() : ui.screen === "checkin" ? checkinView() : ui.screen === "rank" ? rankView() : ui.screen === "look" ? lookView()
    : ui.tab === "stats" ? statsView() : ui.tab === "more" ? moreView() : homeView();
  tabs.hidden = !plan || live;
  if (!tabs.hidden) tabs.innerHTML = [["home", "Heute"], ["stats", "Fortschritt"], ["more", "Mehr"]].map(([k, t]) =>
    `<button type="button" data-act="tab" data-arg="${k}" ${ui.tab === k ? 'aria-current="page"' : ""}>${t}</button>`).join("");
  tick();
  scrollTo(0, keep ? y : 0);
}

/* Uhr zum Aufwärmen (anhalten und fortsetzen) und für Halteübungen (abbrechen) */
let timer = null; // { end, left, done }
const timerLeft = () => Math.max(0, Math.ceil((timer.end ? timer.end - Date.now() : timer.left) / 1000));
function drawTimer() {
  const b = $('[data-act="timer"]');
  if (timer?.end && timerLeft() <= 0) { timer = { end: 0, left: 0, done: true }; beep(); }
  if (!b) return;
  const total = +b.dataset.arg, face = $("#taskClock"), run = !!timer?.end;
  if (face) face.textContent = clock(timer ? timerLeft() : total);
  const text = face
    ? run ? "Uhr stoppen" : timer?.done ? "Uhr neu starten" : timer ? "Uhr fortsetzen" : "Uhr starten"
    : run ? `${clock(timerLeft())}, Uhr stoppen` : timer?.done ? "Fertig, nochmal starten" : `${total} Sekunden starten`;
  if (b.textContent !== text) b.textContent = text;
  b.classList.toggle("run", run);
}
function tick() {
  if (active?.rest) {
    const left = Math.ceil((active.rest.until - Date.now()) / 1000);
    if (left <= 0 && !active.rest.rang) {
      active.rest.rang = true; write("active", active);
      if (left > -3) beep();
    }
    if ($("#clock")) {
      $("#clock").textContent = left > 0 ? clock(left) : "Los";
      $("#clock").classList.toggle("over", left <= 0);
      $("#track").style.width = Math.max(0, Math.min(100, (left / active.rest.total) * 100)) + "%";
    }
  }
  drawTimer();
}
setInterval(tick, 200);

function saveActive() { write("active", active); }
function nextOpen(from) {
  const n = active.order.length;
  for (let k = 1; k <= n; k++) { const p = (from + k) % n, [b, s] = active.order[p]; if (!active.done[doneKey(b, s)]) return p; }
  return -1;
}
function goto(pos) { active.pos = pos; active.rest = null; timer = null; tempo = null; ui.info = false; loadInput(); saveActive(); }

/** Der Kalenderschlüssel bleibt erhalten, auch wenn eine ältere Datei ohne ihn geladen wird. */
function setPlan(p) {
  plan = !p.calendar && plan?.calendar ? { ...p, calendar: plan.calendar } : p;
  write("plan", plan);
  if (cal && !C.checkCalendar(plan, cal)) { cal = null; write("cal", null); }
}

let calAt = 0;
async function loadUpdates(force = false) {
  if (!plan?.calendar || (!force && Date.now() - calAt < 6e5)) return;
  calAt = Date.now();
  try {
    const res = await fetch("plan.json"), next = res.ok && await C.decrypt(plan.calendar.key, await res.json());
    const newer = next && !active && C.newerPlan(plan, next);
    if (newer) {
      plan = newer; write("plan", plan);
      if (plan.news) { meta.news = plan.news; write("meta", meta); }
      if (ui.screen === "look" && ui.look !== "list" && !plan.exercises[ui.look]) { ui.look = "list"; tempo = null; }
      if (ui.screen === "look" ? !tempo : !ui.screen && ui.tab === "home") render(true);
    }
  } catch { calAt = 0; /* ohne Netz gilt der letzte Stand */ }
  try {
    const res = await fetch("kalender.json");
    if (!res.ok) return;
    const next = await C.decrypt(plan.calendar.key, await res.json());
    if (!C.checkCalendar(plan, next) || JSON.stringify(next) === JSON.stringify(cal)) return;
    cal = next; write("cal", cal);
    skip = skip.filter((id) => cal.changes.some((c) => c.id === id)); write("calSkip", skip);
    if (!active && !ui.screen && ui.tab === "home") render(true);
  } catch { calAt = 0; /* ohne Netz gilt der letzte Stand */ }
}

function importText(text) {
  let o;
  try { o = JSON.parse(text); } catch { return toast("Die Datei ist nicht lesbar. Bitte noch einmal vollständig laden."); }
  if (o?.kind === "fynnfit-backup") {
    if (!Array.isArray(o.sessions) || (o.plan && L.checkPlan(o.plan))) return toast("Diese Sicherung ist beschädigt.");
    if (o.plan) setPlan(o.plan);
    sessions = L.mergeSessions(sessions, o.sessions.filter((s) => s && s.id && Array.isArray(s.entries)));
    matches = { ...o.matches, ...matches };
    write("sessions", sessions); write("matches", matches);
    toast(`${sessions.length} Einheiten geladen.`);
  } else {
    const err = L.checkPlan(o);
    if (err) return toast(err);
    setPlan(o); toast("Plan geladen.");
  }
  navigator.storage?.persist?.().catch(() => {});
  ui.tab = "home"; render(); loadUpdates(true);
}

async function exportBackup() {
  const now = new Date().toISOString();
  const body = JSON.stringify({ kind: "fynnfit-backup", version: 1, saved: now, plan, sessions, matches });
  const file = new File([body], `Fynn-Fit-Sicherung-${L.iso(new Date())}.json`, { type: "application/json" });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  } catch (e) { if (e.name !== "AbortError") toast("Die Sicherung hat nicht geklappt."); return; }
  meta.backup = now; write("meta", meta); render(true);
}

/* ---------- Aktionen ---------- */
const act = {
  browserOk() { ui.browserOk = true; render(); },
  file() { $("#file").value = ""; $("#file").click(); },
  paste() { importText($("#paste").value); },
  tab(k) { ui.tab = k; ui.wipe = null; render(); },
  match(v) { matches[L.weekendKey(new Date())] = v; write("matches", matches); render(); },
  matchReset() { matches[L.weekendKey(new Date())] = "ask"; write("matches", matches); render(); },
  newsOk() { delete meta.news; write("meta", meta); render(true); },
  calToggle(id) { skip = skip.includes(id) ? skip.filter((x) => x !== id) : [...skip, id]; write("calSkip", skip); render(true); },
  begin(key) {
    ui.key = key; ui.checkin = {};
    if (L.sessionHasPain(plan, key)) { ui.screen = "checkin"; render(); } else act.start();
  },
  cancel() { ui.screen = null; render(); },
  pain(a) {
    const [site, v] = a.split(":");
    if (active) { active.end[site] = +v; active.note = $("#note").value; saveActive(); } else ui.checkin[site] = +v;
    render(true);
  },
  worse(k) { ui.checkin[k] = !ui.checkin[k]; render(true); },
  start() {
    const now = new Date(), pain = L.sessionHasPain(plan, ui.key), week = L.weekOf(plan, now);
    const built = L.buildSession(plan, ui.key, week, pain ? L.siteLevels(sites(), ui.checkin, sessions) : {}, sessions);
    active = { id: now.toISOString(), key: ui.key, name: plan.sessions[ui.key].name, date: L.iso(now), week: week.number, started: +now,
      pain, checkin: pain ? ui.checkin : null, end: {}, note: "", done: {}, pos: 0, rest: null, ...built };
    ui.screen = null; ui.overview = false; loadInput(); saveActive(); render();
  },
  bump(a) {
    const [f, d] = a.split(":"), b = active.blocks[cur()[0]], i = active.input;
    let v = (i[f] ?? 0) + +d;
    if (f === "w" && b.max) v = Math.min(v, b.max);
    i[f] = Math.max(0, Math.round(v * 100) / 100);
    $("#in-" + f).value = de(i[f]); saveActive();
  },
  info() { ui.info = !ui.info; render(); },
  tempo() {
    if (!active) { tempo = null; return render(); }
    const b = active.blocks[cur()[0]];
    if (tempo) tempo = null;
    else startTempo({ ex: b.ex, name: b.name, info: `Satz ${cur()[1] + 1} von ${b.sets}`, reps: b.hi, end: "Satz eintragen" });
    render();
  },
  look(ex) {
    if (ui.look === "list" && ui.screen === "look") ui.lookY = scrollY;
    else if (!ui.screen) ui.lookY = 0;
    ui.screen = "look"; ui.look = ex; render();
    if (ex === "list") scrollTo(0, ui.lookY);
  },
  tempoTry() { startTempo({ ex: ui.look, name: plan.exercises[ui.look].name, info: "Nur zum Ausprobieren", reps: 3, end: "Zurück" }); render(); },
  clean() { active.input.clean = active.input.clean === false; saveActive(); render(true); },
  timer(s) {
    if (timer?.end) timer = $("#taskClock") ? { end: 0, left: timer.end - Date.now() } : null;
    else timer = { end: Date.now() + (timer && !timer.done ? timer.left : s * 1000) };
    drawTimer();
  },
  log() {
    const [bi, si] = cur(), b = active.blocks[bi], i = active.input, key = doneKey(bi, si), again = !!active.done[key];
    if (b.ex) {
      if (b.load !== "none" && i.w == null) { toast("Trag noch das Gewicht ein."); return $("#in-w").focus(); }
      if (!i.r) return toast("Trag noch die Wiederholungen ein.");
      active.done[key] = { w: b.load === "none" ? null : i.w, r: i.r, ...(b.hsr ? { clean: i.clean !== false } : {}) };
    } else active.done[key] = { r: 1 };
    const n = nextOpen(active.pos);
    if (n < 0) { active.finish = true; active.ended = Date.now(); active.rest = null; saveActive(); return render(); }
    goto(n);
    if (b.rest && !again) active.rest = { until: Date.now() + b.rest * 1000, total: b.rest };
    saveActive(); render();
  },
  restAdd(s) {
    const r = active.rest;
    r.until = Math.max(Date.now(), r.until) + s * 1000; r.rang = r.until <= Date.now(); r.total = Math.max(r.total, (r.until - Date.now()) / 1000);
    saveActive(); tick();
  },
  restEnd() { active.rest = null; saveActive(); render(); },
  goto(a) { const p = active.order.findIndex(([b, s]) => doneKey(b, s) === a); goto(p); render(true); },
  overview() { ui.overview = !ui.overview; ui.wipe = null; render(); },
  jump(bi) {
    let p = active.order.findIndex(([b, s]) => b === +bi && !active.done[doneKey(b, s)]);
    if (p < 0) p = active.order.findIndex(([b]) => b === +bi);
    ui.overview = false; goto(p); render();
  },
  finish() { active.finish = true; active.ended = Date.now(); active.rest = null; ui.overview = false; saveActive(); render(); },
  resume() {
    active.note = $("#note").value; active.finish = false; active.ended = null;
    const n = nextOpen(active.pos); goto(n < 0 ? active.pos : n); render();
  },
  save() {
    const entries = active.blocks.flatMap((b, bi) => {
      const sets = Array.from({ length: b.sets }, (_, s) => active.done[doneKey(bi, s)]).filter(Boolean);
      return b.ex && sets.length ? [{ ex: b.ex, name: b.name, unit: b.unit, load: b.load, measure: b.measure, factor: b.factor, level: b.level, target: { sets: b.sets, lo: b.lo, hi: b.hi }, sets }] : [];
    });
    const s = { id: active.id, key: active.key, name: active.name, date: active.date, week: active.week, minutes: minutes(), checkin: active.checkin,
      end: active.pain ? active.end : null, note: $("#note").value.trim(), entries };
    const now = L.iso(new Date()), before = L.playerLevel(sessions, now);
    sessions = L.mergeSessions([s], sessions); write("sessions", sessions);
    const after = L.playerLevel(sessions, now);
    ui.rankUp = after.rank > before.rank || after.stars > before.stars;
    ui.screen = after.points > before.points ? "rank" : null;
    active = null; timer = null; saveActive(); ui.tab = "home"; render(); toast("Training gespeichert."); loadUpdates(true);
  },
  askWipe(id) { ui.wipe = id; const open = [...document.querySelectorAll("details")].map((d) => d.open); render(true); document.querySelectorAll("details").forEach((d, i) => { d.open = open[i]; }); },
  discard() { active = null; timer = null; saveActive(); ui.screen = null; ui.overview = false; ui.wipe = null; render(); loadUpdates(true); },
  wipe(id) { sessions = sessions.filter((s) => s.id !== id); write("sessions", sessions); ui.wipe = null; render(true); toast("Einheit gelöscht."); },
  export: exportBackup,
};

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) { keepAwake(true); return; }
  wakeAudio();
  act[b.dataset.act](b.dataset.arg);
  keepAwake(true);
});
document.addEventListener("input", (e) => {
  const f = e.target.dataset?.field;
  if (f && active?.input) {
    let v = parse(e.target.value);
    const max = active.blocks[cur()[0]].max;
    if (v != null) v = Math.max(0, f === "w" && max ? Math.min(v, max) : f === "r" ? Math.round(v) : v);
    active.input[f] = v; saveActive();
  }
  if (e.target.id === "note" && active) { active.note = e.target.value; saveActive(); }
});
document.addEventListener("focusin", (e) => { if (e.target.dataset?.field) setTimeout(() => e.target.select(), 0); });
document.addEventListener("change", (e) => {
  if (e.target.dataset?.field && active?.input) e.target.value = active.input[e.target.dataset.field] == null ? "" : de(active.input[e.target.dataset.field]);
  if (e.target.id === "ex") { ui.exercise = e.target.value; render(true); }
  if (e.target.id === "file" && e.target.files[0]) e.target.files[0].text().then(importText);
});
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset?.field) e.target.blur(); });
for (const t of ["pointerdown", "pointermove"]) document.addEventListener(t, chartPointer);

let shown = L.iso(new Date());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") loadUpdates();
  if (document.visibilityState === "visible" && !active && !ui.screen && L.iso(new Date()) !== shown) { shown = L.iso(new Date()); render(); }
});

keepAwake();
render();
loadUpdates();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  // Übungsbilder einmal komplett aufs Gerät holen, damit sie auch ohne Empfang laufen
  const fill = () => navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ figures: moveFiles(L.playerLevel(sessions, L.iso(new Date())).points) })).catch(() => {});
  fill();
  navigator.serviceWorker.addEventListener("controllerchange", fill);
}
