import { DEFAULTS, validateParams } from "./engine.js";
import { PRESETS } from "./presets.js";

// [key, label, min, max, isPercent]
const FIELDS = {
  "The manual task": [
    ["minutesPerRun", "Minutes per run", 0, 1440],
    ["runsPerDay", "Runs per working day", 0, 1000],
  ],
  "Building it": [
    ["buildBestHours", "Build hours, best guess", 0, 10000],
    ["buildP90Hours", "Build hours, pessimistic", 0, 20000],
    ["buildHoursPerDay", "Build hours per day (0 = instant)", 0, 24],
    ["pNeverShips", "Never ships (%)", 0, 100, true],
  ],
  "Running it": [
    ["exceptionRate", "Exceptions done by hand (%)", 0, 100, true],
    ["residualMinutesPerRun", "Checking minutes per run", 0, 1440],
    ["upkeepHoursPerMonth", "Upkeep hours per month", 0, 700],
    ["breaksPerYear", "Breakages per year", 0, 200],
    ["fixBestHours", "Fix hours, best guess", 0, 1000],
    ["fixP90Hours", "Fix hours, pessimistic", 0, 2000],
    ["downtimeDays", "Days down per breakage", 0, 220],
    ["pRetiredPerYear", "Retired early, per year (%)", 0, 100, true],
  ],
  "Money view": [
    ["hourlyCost", "Staff cost per hour (EUR)", 0, 10000],
    ["runningCostPerYear", "Running costs per year (EUR)", 0, 10000000],
  ],
  "Simulation": [
    ["horizonYears", "Horizon (years)", 1, 10],
    ["workdaysPerYear", "Working days per year", 1, 365],
    ["runs", "Simulated futures", 100, 20000],
    ["seed", "Random seed", 0, 4294967295],
  ],
};
const ALL = Object.values(FIELDS).flat();
const LABELS = Object.fromEntries(ALL.map((f) => [f[0], f[1].replace(" (%)", "")]));

const $ = (id) => document.getElementById(id);
const days = (x) => (Number.isFinite(x) ? `${Math.round(x)} days` : "–");
const hours = (x) => (Number.isFinite(x) ? `${Math.round(x).toLocaleString("en")} h` : "–");
const pct = (x) => `${Math.round(x * 100)}%`;
const num = (x) => Number(x.toPrecision(3)).toLocaleString("en");

// ---------- Inputs ----------

$("fields").innerHTML = Object.entries(FIELDS).map(([group, fields]) =>
  `<fieldset><legend>${group}</legend>${fields.map(([key, label, min, max]) =>
    `<label for="${key}">${label}<input id="${key}" type="number" min="${min}" max="${max}" step="${["runs", "seed", "workdaysPerYear", "downtimeDays"].includes(key) ? "1" : "any"}" required></label>`).join("")}</fieldset>`).join("");

function setInputs(values) {
  for (const [key, , , , isPct] of ALL) $(key).value = ["runs", "seed", "workdaysPerYear", "downtimeDays"].includes(key) ? values[key] : Number((values[key] * (isPct ? 100 : 1)).toPrecision(4));
}

let preset = "Personal script";
// Keep exact preset values (e.g. 12/220 runs per day) until the field is edited.
let params = { ...DEFAULTS };
const dirty = new Set();
let timer;

for (const name of Object.keys(PRESETS)) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = name;
  b.onclick = () => { clearTimeout(timer); dirty.clear(); $("error").textContent = ""; preset = name; params = { ...DEFAULTS, ...PRESETS[name] }; setInputs(params); markPreset(); run(); };
  $("presets").append(b);
}
function markPreset() {
  for (const b of $("presets").children) b.setAttribute("aria-pressed", String(b.textContent === preset));
}

$("form").addEventListener("input", (e) => {
  const field = ALL.find((f) => f[0] === e.target.id);
  if (!field) return;
  dirty.add(field[0]);
  preset = null;
  markPreset();
  clearTimeout(timer);
  timer = setTimeout(() => {
    const bad = ALL.find(([key]) => !$(key).validity.valid);
    $("error").textContent = bad ? `Check "${bad[1]}": enter a ${$(bad[0]).step === "1" ? "whole " : ""}number from ${bad[2]} to ${bad[3]}. Results show the last valid inputs.` : "";
    if (bad) return;
    const candidate = { ...params };
    for (const key of dirty) {
      const field = ALL.find((f) => f[0] === key);
      candidate[key] = Number($(key).value) / (field[4] ? 100 : 1);
    }
    try { validateParams(candidate); }
    catch (err) { $("error").textContent = readable(err.message) + " Results show the last valid inputs."; return; }
    params = candidate;
    dirty.clear();
    run();
  }, 350);
});
$("form").addEventListener("submit", (e) => e.preventDefault());

// Engine errors name parameters; show the field labels instead.
function readable(message) {
  const text = message.replace(/\b[a-z]+[A-Z]\w*\b/g, (word) => (LABELS[word] ? `"${LABELS[word]}"` : word));
  return text.replace("; a zero median requires a zero P90", "; if the best guess is 0, the pessimistic value must be 0 too");
}

// On narrow screens the assumptions start folded, so results are near the top.
const narrowScreen = matchMedia("(max-width:820px)");
const foldAssumptions = () => { $("assumptions").open = !narrowScreen.matches; };
narrowScreen.addEventListener("change", foldAssumptions);
foldAssumptions();

let resizeTimer, lastWidth = innerWidth;
addEventListener("resize", () => {
  if (innerWidth === lastWidth) return;
  lastWidth = innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (main) fan(); if (tornadoRows) tornado(tornadoRows); }, 150);
});

// ---------- Simulation ----------

let worker;
let main = null;
let need;
let sampleRuns;

function run() {
  worker?.terminate();
  worker = new Worker("worker.js", { type: "module" });
  need = undefined;
  $("results").classList.add("busy");
  $("gap").textContent = "Calculating…";
  $("tornado").textContent = "Calculating…";
  $("tornadoTable").textContent = "";
  tornadoRows = undefined;
  worker.onerror = () => { $("results").classList.remove("busy"); $("error").textContent = "The simulation failed to run. Try reloading the page."; };
  worker.onmessage = ({ data }) => {
    if (data.type === "main") { main = data.result; $("results").classList.remove("busy"); tiles(); fan(); }
    if (data.type === "gap") gap(data.result);
    if (data.type === "need") { need = data.result; tiles(); }
    if (data.type === "sensitivity") { sampleRuns = data.runs; tornado(data.result); }
  };
  worker.postMessage(params);
}

function tiles() {
  const r = main, p = r.params, net = r.netHoursAtHorizon;
  const tile = (label, value, note) => `<div class="tile">${label}<b>${value}</b><span class="muted">${note}</span></div>`;
  const euro = p.hourlyCost > 0 ? `Median net capacity value about €${Math.round(net.p50 * p.hourlyCost).toLocaleString("en")} (not cash)` : "Time only";
  $("tiles").innerHTML =
    tile("Chance of breaking even", pct(r.pBreakEven), `within ${p.horizonYears} years; ${pct(r.pEndProfitable)} end ahead`) +
    tile("Median break-even", days(r.breakEvenDays.p50), `working days, among those that do; naive answer: ${days(r.naiveBreakEvenDays)}`) +
    tile("Net staff-hour equivalents at the end", hours(net.p50), `1 in 10 below ${hours(net.p10)}, 1 in 10 above ${hours(net.p90)}. ${euro}`) +
    tile("Runs a day for an 80% chance", need === undefined ? "…" : need === null ? "Target not reached" : num(need), `you have ${num(p.runsPerDay)}; search up to 1,000/day`);
}

function gap(g) {
  $("gap").textContent = !Number.isFinite(g.full) || !Number.isFinite(g.calendarOnly)
    ? `The naive answer is ${days(g.naive)}. No break-even within the horizon, so the gap cannot be split.`
    : `Naive: ${days(g.naive)}. With build scheduling alone: ${days(g.calendarOnly)}. With all assumptions: ${days(g.full)} (median among futures that reach break-even). These are scenario comparisons, not causal contributions.`;
}

// ---------- Charts ----------

// Charts are drawn at their on-screen width, so text keeps its size on narrow screens.
const chartWidth = (box) => Math.max(260, Math.round(box.clientWidth) || 800);
const svg = (W, h, body, label) => `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${label}">${body}</svg><div class="tip"></div>`;

function ticks(min, max, count) {
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find((m) => m * mag >= raw) * mag;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v + 0); // + 0 turns -0 into 0
  return out;
}

function showTip(box, x, y, html) {
  const tip = box.querySelector(".tip");
  tip.innerHTML = html;
  tip.style.display = "block";
  tip.style.left = `${box.scrollLeft + Math.max(0, Math.min(x + 12, box.clientWidth - tip.offsetWidth))}px`;
  tip.style.top = `${box.scrollTop + y + 12}px`;
}

function fan() {
  const box = $("fan"), W = chartWidth(box), narrow = W < 500;
  const data = main.fan, N = main.horizonDays, H = narrow ? 260 : 340, L = narrow ? 44 : 56, R = 16, T = 18, B = 40;
  let min = Math.min(0, ...data.map((d) => d.p10)), max = Math.max(0, ...data.map((d) => d.p90));
  if (max === min) max = min + 1;
  const x = (day) => L + (day / N) * (W - L - R);
  const y = (v) => T + ((max - v) / (max - min)) * (H - T - B);
  const path = (pts) => pts.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");

  let s = "";
  for (const v of ticks(min, max, 5)) s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v.toLocaleString("en")}</text>`;
  for (const v of ticks(0, N, narrow ? 4 : 6)) s += `<text x="${x(v)}" y="${H - B + 18}" text-anchor="middle">${v}</text>`;
  s += `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">Working days since the build started</text>`;
  s += `<path d="${path(data.map((d) => [d.day, d.p90]))}${path([...data].reverse().map((d) => [d.day, d.p10])).replace("M", "L")}Z" fill="var(--band)"/>`;
  s += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--muted)" stroke-width="1.5"/>`;
  const naive = main.naiveBreakEvenDays;
  if (naive <= N) s += `<line x1="${x(naive)}" x2="${x(naive)}" y1="${T}" y2="${H - B}" stroke="var(--muted)" stroke-dasharray="4 4"/><text x="${x(naive) + (naive > N * 0.8 ? -6 : 6)}" y="${T - 4}" text-anchor="${naive > N * 0.8 ? "end" : "start"}">Naive break-even</text>`;
  s += `<path d="${path(data.map((d) => [d.day, d.p50]))}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linejoin="round"/>`;
  s += `<g class="cross" style="display:none"><line y1="${T}" y2="${H - B}" stroke="var(--ink)" opacity=".35"/><circle r="4.5" fill="var(--blue)" stroke="var(--surface)" stroke-width="2"/></g>`;
  s += `<rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/>`;

  box.innerHTML = svg(W, H, s, "Cumulative net staff-hour equivalents over time: median with the 10th to 90th percentile range");
  const cross = box.querySelector(".cross"), hit = box.querySelector(".hit");
  hit.onpointerdown = hit.onpointermove = (e) => {
    const rect = box.querySelector("svg").getBoundingClientRect();
    const day = (((e.clientX - rect.left) / rect.width) * W - L) / (W - L - R) * N;
    const d = data.reduce((a, b) => (Math.abs(b.day - day) < Math.abs(a.day - day) ? b : a));
    cross.style.display = "";
    cross.querySelector("line").setAttribute("x1", x(d.day));
    cross.querySelector("line").setAttribute("x2", x(d.day));
    cross.querySelector("circle").setAttribute("cx", x(d.day));
    cross.querySelector("circle").setAttribute("cy", y(d.p50));
    const boxRect = box.getBoundingClientRect();
    showTip(box, e.clientX - boxRect.left, e.clientY - boxRect.top, `<b>Day ${d.day}</b><br>P90: ${hours(d.p90)}<br>Median: ${hours(d.p50)}<br>P10: ${hours(d.p10)}`);
  };
  hit.onpointerleave = (e) => { if (e.pointerType === "touch") return; cross.style.display = "none"; box.querySelector(".tip").style.display = "none"; };

  $("fanTable").innerHTML = `<table><tr><th>Working day</th><th>P10</th><th>Median</th><th>P90</th></tr>${data.filter((_, i) => i % 10 === 9 || i === data.length - 1)
    .map((d) => `<tr><td>${d.day}</td><td>${hours(d.p10)}</td><td>${hours(d.p50)}</td><td>${hours(d.p90)}</td></tr>`).join("")}</table>`;
}

let tornadoRows;

function tornado(rows) {
  tornadoRows = rows;
  const box = $("tornado"), W = chartWidth(box), narrow = W < 500;
  // On narrow screens each label sits above its bars instead of beside them.
  const L = narrow ? 8 : 210, R = narrow ? 8 : 40, labelH = narrow ? 18 : 0, rowH = 30 + labelH, T = 8, H = T + rows.length * rowH + 46;
  const deltas = rows.flatMap((r) => [r.pLo - r.base, r.pHi - r.base]);
  const m = Math.max(0.05, ...deltas.map(Math.abs));
  const x = (d) => L + ((d + m) / (2 * m)) * (W - L - R);
  const points = (d) => `${d > 0 ? "+" : ""}${Math.round(d * 100)}`;
  const value = (key, v) => (ALL.find((f) => f[0] === key)[4] ? pct(v) : num(v));

  // The zero line is drawn first, so bars and labels sit on top of it.
  let s = `<line x1="${x(0)}" x2="${x(0)}" y1="${T}" y2="${H - 42}" stroke="var(--muted)" opacity=".5"/>`;
  rows.forEach((r, i) => {
    const y = T + i * rowH;
    s += narrow ? `<text x="${L}" y="${y + 13}" style="paint-order:stroke;stroke:var(--surface);stroke-width:6px">${LABELS[r.key]}</text>` : `<text x="${L - 10}" y="${y + rowH / 2 + 4}" text-anchor="end">${LABELS[r.key]}</text>`;
    for (const [delta, color, offset] of [[r.pLo - r.base, "var(--blue)", 4], [r.pHi - r.base, "var(--orange)", 16]]) {
      const x0 = x(0), x1 = x(delta), len = Math.abs(x1 - x0), rad = Math.min(4, len), dir = Math.sign(delta) || 1;
      if (len < 0.5) continue;
      // Rounded at the data end, square at the baseline.
      const top = y + labelH + offset;
      s += `<path d="M${x0},${top}H${x1 - dir * rad}Q${x1},${top} ${x1},${top + 5}Q${x1},${top + 10} ${x1 - dir * rad},${top + 10}H${x0}Z" fill="${color}"/>`;
    }
    s += `<rect class="hit" data-i="${i}" x="0" y="${y}" width="${W}" height="${rowH}" fill="transparent"/>`;
  });
  s += `<text x="${x(-m)}" y="${H - 24}">${points(-m)} points</text><text x="${W / 2}" y="${H - 6}" text-anchor="middle">Baseline ${pct(rows[0].base)} (${sampleRuns.toLocaleString("en")}-run sample)</text><text x="${x(m)}" y="${H - 24}" text-anchor="end">${points(m)} points</text>`;

  box.innerHTML = svg(W, H, s, "How much each input changes the chance of breaking even");
  for (const hit of box.querySelectorAll(".hit")) {
    const r = rows[hit.dataset.i];
    hit.onpointerdown = hit.onpointermove = (e) => {
      const rect = box.getBoundingClientRect();
      showTip(box, e.clientX - rect.left, e.clientY - rect.top,
        `<b>${LABELS[r.key]}</b><br>${value(r.key, r.lo)}: ${pct(r.pLo)} chance<br>${value(r.key, r.hi)}: ${pct(r.pHi)} chance`);
    };
    hit.onpointerleave = (e) => { if (e.pointerType !== "touch") box.querySelector(".tip").style.display = "none"; };
  }
  $("tornadoTable").innerHTML = `<table><tr><th>Input</th><th>Lower value</th><th>Chance</th><th>Higher value</th><th>Chance</th></tr>${rows
    .map((r) => `<tr><td>${LABELS[r.key]}</td><td>${value(r.key, r.lo)}</td><td>${pct(r.pLo)}</td><td>${value(r.key, r.hi)}</td><td>${pct(r.pHi)}</td></tr>`).join("")}</table>`;
}

setInputs(params);
markPreset();
run();
