import { DEFAULTS, validateParams } from "./engine.js";
import { PRESETS } from "./presets.js";
import defaultMessages from "./default-result.js";

// [key, label, min, max, isPercent]
const FIELDS = {
  "The manual task": [
    ["minutesPerRun", "Minutes per run", 0, 1440],
    ["runsPerDay", "Runs per working day", 0, 1000],
    ["horizonYears", "Planning horizon (years)", 1, 10],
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

// ---------- Theme ----------
const systemTheme = matchMedia("(prefers-color-scheme:dark)");
function refreshTheme() {
  const dark = document.documentElement.dataset.theme === "dark" ||
    (!document.documentElement.dataset.theme && systemTheme.matches);
  $("theme-label").textContent = dark ? "Light mode" : "Dark mode";
  $("theme-symbol").textContent = dark ? "☀" : "☾";
  $("theme-toggle").setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
}
$("theme-toggle").addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme === "dark" ||
    (!document.documentElement.dataset.theme && systemTheme.matches);
  const theme = dark ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("automation-trap-theme", theme); } catch {}
  refreshTheme();
});
systemTheme.addEventListener("change", refreshTheme);
refreshTheme();

// ---------- Inputs ----------

const HELP = {
  minutesPerRun: "How long a person takes to complete the task once.",
  runsPerDay: "For monthly tasks, divide annual runs by working days.",
  horizonYears: "How long you are willing to wait to recover the investment.",
  buildBestHours: "Typical total development and testing effort (median).",
  buildP90Hours: "An estimate you expect to exceed only 1 time in 10; at least the typical effort.",
  buildHoursPerDay: "Time available to build each working day; 0 assumes instant launch after the cost is booked.",
  pNeverShips: "Chance development is abandoned before the automation goes live.",
  exceptionRate: "Share of all runs that still require the full manual task.",
  residualMinutesPerRun: "Time to check or trigger each successfully automated run.",
  upkeepHoursPerMonth: "Routine monitoring and updates, excluding repairs.",
  breaksPerYear: "Expected failures per year while operational.",
  fixBestHours: "Typical effort to repair one failure (median).",
  fixP90Hours: "Repair effort you expect to exceed only 1 time in 10.",
  downtimeDays: "Working days per failure when the task returns to manual work.",
  pRetiredPerYear: "Annual chance the automation is no longer needed or usable.",
  hourlyCost: "Staff capacity value, not necessarily money saved; 0 for time only.",
  runningCostPerYear: "Licences, infrastructure or API fees per operational year.",
  workdaysPerYear: "Working days used to convert years and months into model time.",
  runs: "Number of possible futures to sample.",
  seed: "Random-number starting point; identical settings reproduce the same results."
};
// Sliders cover a practical range, expanding to include larger typed/preset values.
const SLIDERS = { minutesPerRun: 60, runsPerDay: 30, horizonYears: 10, pNeverShips: 100, exceptionRate: 100, pRetiredPerYear: 100 };
function sliderMarkup(key, label, min) {
  if (!(key in SLIDERS)) return "";
  return `<input type="range" id="slider-${key}" aria-label="Adjust ${label}" aria-describedby="help-${key}" min="${min}" max="${SLIDERS[key]}" step="any"><div class="range-ends" aria-hidden="true"><span>${min}</span><span id="max-${key}">${SLIDERS[key]}</span></div>`;
}
function syncSlider(key, resize = true) {
  if (!(key in SLIDERS) || !$(key).validity.valid) return;
  const slider = $("slider-" + key), value = Number($(key).value);
  if (resize) slider.max = Math.max(SLIDERS[key], value);
  slider.value = value;
  slider.setAttribute("aria-valuetext", $(key).value + (key.startsWith("p") || key === "exceptionRate" ? "%" : ""));
  $("max-" + key).textContent = slider.max;
}
$("fields").innerHTML = Object.entries(FIELDS).map(([group, fields], i) => {
  const section = `<fieldset><legend>${group}</legend>${fields.map(([key, label, min, max]) =>
    `<label for="${key}">${label}<input id="${key}" aria-describedby="help-${key}" type="number" min="${min}" max="${max}" step="${["runs", "seed", "workdaysPerYear", "downtimeDays"].includes(key) ? "1" : "any"}" required></label>${sliderMarkup(key, label, min)}<p class="field-help" id="help-${key}">${HELP[key]}</p>`).join("")}</fieldset>`;
  return i === 0 ? section.replace("</legend>", "</legend><p class=\"quick-note\">Drag a slider or type a value to explore.</p>") : `<details class="field-group"${i === 1 ? " open" : ""}><summary>${group}</summary>${section}</details>`;
}).join("");

function setInputs(values) {
  for (const [key, , , , isPct] of ALL) {
    $(key).value = ["runs", "seed", "workdaysPerYear", "downtimeDays"].includes(key) ? values[key] : Number((values[key] * (isPct ? 100 : 1)).toPrecision(4));
    syncSlider(key);
  }
}

const PRESET_NOTES = {
  "Personal script": "A frequent, small repetitive task automated with a personal script.",
  "RPA bot on a supplier portal": "A bot that depends on a changing third-party portal.",
  "Monthly report": "A time-consuming task that happens only twelve times a year.",
  "LLM document processing": "A language-model workflow with review, exceptions and API costs."
};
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
  $("scenario-note").textContent = preset ? PRESET_NOTES[preset] : "Custom scenario — estimates update automatically after valid edits.";
}

$("form").addEventListener("input", (e) => {
  const sliderEdit = e.target.id.startsWith("slider-");
  const key = sliderEdit ? e.target.id.slice(7) : e.target.id;
  const field = ALL.find((f) => f[0] === key);
  if (!field) return;
  if (sliderEdit) $(key).value = Number(Number(e.target.value).toPrecision(3));
  syncSlider(key, !sliderEdit);
  dirty.add(field[0]);
  $("pin-baseline").disabled = true;
  $("status").textContent = "Checking your edits…";
  preset = null;
  markPreset();
  clearTimeout(timer);
  timer = setTimeout(() => {
    const bad = ALL.find(([key]) => !$(key).validity.valid);
    $("error").textContent = bad ? `Check "${bad[1]}": enter a ${$(bad[0]).step === "1" ? "whole " : ""}number from ${bad[2]} to ${bad[3]}. Results show the last valid inputs.` : "";
    if (bad) { $("status").textContent = "Results not updated — check inputs."; return; }
    const candidate = { ...params };
    for (const key of dirty) {
      const field = ALL.find((f) => f[0] === key);
      candidate[key] = Number($(key).value) / (field[4] ? 100 : 1);
    }
    try { validateParams(candidate); }
    catch (err) { $("error").textContent = readable(err.message) + " Results show the last valid inputs."; $("status").textContent = "Results not updated — check inputs."; return; }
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
const narrowScreen = matchMedia("(max-width:900px)");
const foldAssumptions = () => { $("assumptions").open = !narrowScreen.matches; };
narrowScreen.addEventListener("change", foldAssumptions);
foldAssumptions();

// Observe actual container widths, including layout changes without viewport resizing.
let resizeTimer, observedWidths = new Map();
const resizeCharts = () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (main) fan(); if (tornadoRows) tornado(tornadoRows); }, 100);
};
if (typeof ResizeObserver !== "undefined") {
  const observer = new ResizeObserver(entries => {
    let changed = false;
    for (const entry of entries) {
      const width = Math.round(entry.contentRect.width);
      if (observedWidths.get(entry.target) !== width) changed = true;
      observedWidths.set(entry.target, width);
    }
    if (changed) resizeCharts();
  });
  observer.observe($("fan"));
  observer.observe($("tornado"));
} else {
  addEventListener("resize", resizeCharts);
}

// ---------- Simulation ----------

let worker;
let main = null;
let need;
let sampleRuns;
let baseline = null, resultName = "Personal script", timelineIndex = null;

function renderComparison() {
  if (!main || !baseline) return;
  const r = main, b = baseline.result;
  $("baseline-compare").hidden = false;
  $("clear-baseline").hidden = false;
  $("baseline-name").textContent = "Baseline · " + baseline.name;
  $("current-name").textContent = "Current · " + resultName;
  $("baseline-chance").textContent = pct(b.pBreakEven);
  $("current-chance").textContent = pct(r.pBreakEven);
  $("baseline-net").textContent = hours(b.netHoursAtHorizon.p50) + " median net capacity";
  $("current-net").textContent = hours(r.netHoursAtHorizon.p50) + " median net capacity";
  const sameHorizon = r.params.horizonYears === b.params.horizonYears && r.params.workdaysPerYear === b.params.workdaysPerYear;
  const delta = Math.round((r.pBreakEven - b.pBreakEven) * 1000) / 10;
  $("compare-delta").textContent = sameHorizon ? `${delta > 0 ? "+" : ""}${delta} percentage points in break-even chance` : "Different planning horizons — compare with caution.";
  $("compare-context").textContent = `Baseline: ${b.params.horizonYears} years, ${b.params.runs.toLocaleString("en")} futures. Current: ${r.params.horizonYears} years, ${r.params.runs.toLocaleString("en")} futures. Capacity is in staff-hour equivalents. Differences reflect the selected assumptions and simulation sampling, not causal effects.`;
}
$("pin-baseline").addEventListener("click", () => {
  if (!main || dirty.size || $("results").classList.contains("busy")) return;
  baseline = { result: main, name: resultName };
  $("pin-baseline").textContent = "Replace baseline";
  $("compare-help").textContent = "Compare with saved outlook";
  $("baseline-tag").textContent = "Baseline: " + baseline.name;
  $("baseline-tag").hidden = false;
  renderComparison();
  fan();
});
$("clear-baseline").addEventListener("click", () => {
  baseline = null;
  $("baseline-compare").hidden = true;
  $("clear-baseline").hidden = true;
  $("pin-baseline").textContent = "Pin as baseline";
  $("baseline-tag").hidden = true;
  $("compare-help").textContent = "Compare with another scenario";
  if (main) fan();
  $("pin-baseline").focus();
});

function run() {
  const name = preset || "Custom scenario";
  $("pin-baseline").disabled = true;
  if (baseline) $("compare-delta").textContent = "Updating current scenario…";
  worker?.terminate();
  worker = new Worker("worker.js", { type: "module" });
  need = undefined;
  $("results").classList.add("busy");
  $("status").textContent = "Simulating possible futures…";
  $("fan-insight").textContent = "Calculating…";
  $("sensitivity-insight").textContent = "Calculating…";
  $("gap").textContent = "Calculating…";
  $("tornado").textContent = "Calculating…";
  $("tornadoTable").textContent = "";
  tornadoRows = undefined;
  worker.onerror = () => { $("results").classList.remove("busy"); $("error").textContent = "The simulation failed to run. Try reloading the page."; $("status").textContent = "Simulation failed."; };
  worker.onmessage = ({ data }) => applyResult(data, name);
  worker.postMessage(params);
}

function applyResult(data, name) {
  if (data.type === "main") { main = data.result; resultName = name; timelineIndex = null; $("results").classList.remove("busy"); tiles(true); fan(); renderComparison(); $("pin-baseline").disabled = !!dirty.size; if (!dirty.size) $("status").textContent = "Outlook ready; comparing assumptions…"; }
  if (data.type === "gap") gap(data.result);
  if (data.type === "need") { need = data.result; tiles(); }
  if (data.type === "sensitivity") { sampleRuns = data.runs; tornado(data.result); if (!dirty.size) $("status").textContent = "Results up to date."; }
}

function tiles(animate = false) {
  const r = main, p = r.params, net = r.netHoursAtHorizon;
  const tile = (label, value, note, cls = "") => `<div class="tile ${cls}"><span class="tile-label">${label}</span><b>${value}</b><span class="muted">${note}</span></div>`;
  const euro = p.hourlyCost > 0 ? ` Median net capacity value: €${Math.round(net.p50 * p.hourlyCost).toLocaleString("en")} (not cash).` : "";
  const reached = Math.round(r.pBreakEven * p.runs);
  $("result-context").textContent = `${p.horizonYears}-year horizon · ${p.runs.toLocaleString("en")} simulated futures`;
  $("tiles").innerHTML =
    `<div class="tile primary"><span class="tile-label">Chance of breaking even within ${p.horizonYears} years</span><b>${pct(r.pBreakEven)}</b>
    <span class="muted">${reached.toLocaleString("en")} of ${p.runs.toLocaleString("en")} simulated futures recover their investment at least once under these assumptions.</span>
    <div class="prob-track" aria-hidden="true"><span style="width:${r.pBreakEven * 100}%"></span></div>
    <div class="prob-labels"><span>Reach break-even: ${pct(r.pBreakEven)}</span><span>Do not: ${pct(1-r.pBreakEven)}</span></div>
    <p class="muted" style="margin-top:10px">${pct(r.pEndProfitable)} end ahead at the horizon. Reaching break-even once does not guarantee staying ahead.</p></div>` +
    tile("When does it pay back?", Number.isFinite(r.breakEvenDays.p50) ? days(r.breakEvenDays.p50) : "Not reached", `Median in working days, only among futures that reach break-even; naive answer: ${days(r.naiveBreakEvenDays)}.`) +
    tile("Net capacity at the horizon", hours(net.p50), `Median staff-hour equivalents. Middle 80%: ${hours(net.p10)} to ${hours(net.p90)}.${euro}`, net.p50 > 0 ? "gain" : net.p50 < 0 ? "loss" : "") +
    tile("How often would the task need to run?", need === undefined ? "Calculating…" : need === null ? "80% target not reached" : `${num(need)} runs/day`,
    need === null ? `Even the search up to 1,000 runs/day did not find an 80% chance with other assumptions fixed. Review the risks, not just task frequency. The search uses 2,000 simulated futures per estimate.` : `Estimated frequency needed for an 80% chance of breaking even, holding everything else fixed. Current: ${num(p.runsPerDay)} runs/day. Search: 0.01–1,000/day, using 2,000 simulated futures per estimate.`, "target");
  if (animate) for (const el of $("tiles").children) el.classList.add("updated");
  $("fan-insight").textContent = `At the end of ${p.horizonYears} years, approximately 1 in 10 simulated outcomes are below ${hours(net.p10)} and 1 in 10 above ${hours(net.p90)}. This spread reflects the assumptions, not guaranteed bounds.`;
}

function gap(g) {
  const valid = Number.isFinite(g.full) && Number.isFinite(g.calendarOnly);
  $("gap").innerHTML = `<div class="comparison"><div><span class="muted">Perfect-world estimate</span><strong>${days(g.naive)}</strong></div><div><span class="muted">With build scheduling</span><strong>${days(g.calendarOnly)}</strong></div><div><span class="muted">With all modeled risks</span><strong>${days(g.full)}</strong></div></div><p class="muted">${valid ? "The full-model median includes only futures that break even. These are scenario comparisons, not causal contributions." : "At least one scenario has no finite break-even estimate, so a delay cannot be compared directly."} All times are working days.</p>`;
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
  const data = main.fan, N = main.horizonDays, H = narrow ? 275 : 345, L = narrow ? 39 : 56, R = narrow ? 54 : 86, T = 22, B = 43;
  // Only draw the baseline over observed days within the current planning horizon.
  const ghost = baseline ? baseline.result.fan.filter(d => d.day <= N) : [];
  $("ghost-legend").hidden = !ghost.length;
  let min = Math.min(0, ...data.map((d) => d.p10), ...ghost.map(d => d.p50)), max = Math.max(0, ...data.map((d) => d.p90), ...ghost.map(d => d.p50));
  if (max === min) max = min + 1;
  const x = (day) => L + (day / N) * (W - L - R);
  const y = (v) => T + ((max - v) / (max - min)) * (H - T - B);
  const path = (pts) => pts.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");

  // The domain includes zero and the visible baseline. Label positions are adjusted, not the data.
  const right = W - R;
  const axisValue = v => Math.abs(v) >= 10000 ? new Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 3 }).format(v) : v.toLocaleString("en", {maximumFractionDigits: 1});
  let s = "";
  if (min < 0) s += `<rect class="loss-zone" x="${L}" y="${y(0)}" width="${right-L}" height="${H-B-y(0)}" fill="var(--semantic-loss-bg)"/>`;
  for (const v of ticks(min, max, 5)) s += `<line x1="${L}" x2="${right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--border-subtle)"/><text class="axis-number" x="${L-6}" y="${y(v)+4}" text-anchor="end">${axisValue(v)}</text>`;
  for (const v of ticks(0, N, narrow ? 3 : 6)) s += `<text class="axis-number" x="${x(v)}" y="${H-B+17}" text-anchor="middle">${v}</text>`;
  s += `<text x="${(L+right)/2}" y="${H-5}" text-anchor="middle">Working days since kickoff</text>`;
  s += `<path class="fan-band" d="${path(data.map(d=>[d.day,d.p90]))}${path([...data].reverse().map(d=>[d.day,d.p10])).replace("M","L")}Z" fill="var(--chart-band-fill)"/>`;
  for (const bound of ["p10","p90"]) s += `<path d="${path(data.map(d=>[d.day,d[bound]]))}" fill="none" stroke="var(--chart-band-stroke)" stroke-width="1"/>`;
  s += `<line class="zero-line" x1="${L}" x2="${right}" y1="${y(0)}" y2="${y(0)}" stroke="var(--chart-zero-line)" stroke-width="1.5" stroke-dasharray="3 3"/>`;
  const naive = main.naiveBreakEvenDays;
  if (Number.isFinite(naive) && naive <= N) s += `<line class="naive-marker" x1="${x(naive)}" x2="${x(naive)}" y1="${T}" y2="${H-B}" stroke="var(--chart-naive)" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${x(naive)}" y="${T-7}" text-anchor="${naive>N*.7?"end":"start"}" style="fill:var(--naive-text)">Simple</text>`;
  if (ghost.length) {
    s += `<path class="baseline-ghost" d="${path(ghost.map(d=>[d.day,d.p50]))}" fill="none" stroke="var(--chart-baseline)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round"/>`;
    if (ghost.length === 1) s += `<circle cx="${x(ghost[0].day)}" cy="${y(ghost[0].p50)}" r="3" fill="var(--chart-baseline)"/>`;
  }
  s += `<path class="median-line" d="${path(data.map(d=>[d.day,d.p50]))}" fill="none" stroke="var(--chart-median)" stroke-width="2.75" stroke-linejoin="round"/>`;
  const end = data[data.length-1];
  const labels = [
    {text:"P90", value:end.p90, color:"var(--text-secondary)"},
    {text:"Median", value:end.p50, color:"var(--link)", bold:true},
    {text:"P10", value:end.p10, color:"var(--text-secondary)"},
    {text:narrow?"0 h":"0 h break-even", value:0,color:"var(--text-secondary)"}
  ];
  if (ghost.length && ghost[ghost.length-1].day === N) labels.push({text:"Baseline",value:ghost[ghost.length-1].p50,color:"var(--text-secondary)",dash:true});
  // Space overlapping end labels while keeping thin leaders anchored at their true values.
  labels.sort((a,b)=>y(a.value)-y(b.value));
  for (let i=0;i<labels.length;i++) labels[i].py=Math.max(T+6,y(labels[i].value),i?labels[i-1].py+15:T+6);
  for (let i=labels.length-1;i>=0;i--) labels[i].py=Math.min(labels[i].py,H-B-4,i<labels.length-1?labels[i+1].py-15:H-B-4);
  for (const label of labels) {
    s += `<path d="M${right},${y(label.value)} L${right+5},${label.py}" fill="none" stroke="${label.color}" opacity=".6"${label.dash?' stroke-dasharray="2 2"':''}/><text class="end-label" x="${right+7}" y="${label.py+4}" style="fill:${label.color};font-weight:${label.bold?700:500}">${label.text}</text>`;
  }
  s += `<g class="cross" style="display:none"><line y1="${T}" y2="${H-B}" stroke="var(--text-primary)" opacity=".4"/><circle class="cross-median" r="4.5" fill="var(--chart-median)" stroke="var(--bg-surface)" stroke-width="2"/><circle class="cross-p10" r="2.5" fill="var(--text-secondary)"/><circle class="cross-p90" r="2.5" fill="var(--text-secondary)"/></g>`;
  s += `<rect class="hit" x="${L}" y="${T}" width="${right-L}" height="${H-T-B}" fill="transparent"/>`;

  box.innerHTML = svg(W, H, s, "Cumulative net staff-hour equivalents over time: median with the 10th to 90th percentile range");
  const cross = box.querySelector(".cross"), hit = box.querySelector(".hit");
  const scrub = $("timeline-slider");
  $("timeline").hidden = false;
  $("timeline-readout").hidden = false;
  scrub.max = data.length - 1;
  function select(index) {
    timelineIndex = index;
    const d = data[index];
    scrub.value = index;
    scrub.setAttribute("aria-valuetext", "Working day " + d.day);
    $("timeline-day").textContent = "Day " + d.day;
    for (const [id, value] of [["timeline-p10", d.p10], ["timeline-p50", d.p50], ["timeline-p90", d.p90]]) {
      const exact = hours(value);
      $(id).textContent = Math.abs(value) >= 10000 ? new Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 3 }).format(value) + " h" : exact;
      $(id).title = exact;
    }
    cross.style.display = "";
    cross.querySelector("line").setAttribute("x1", x(d.day));
    cross.querySelector("line").setAttribute("x2", x(d.day));
    for (const [selector, value] of [[".cross-median",d.p50],[".cross-p10",d.p10],[".cross-p90",d.p90]]) {
      cross.querySelector(selector).setAttribute("cx",x(d.day));
      cross.querySelector(selector).setAttribute("cy",y(value));
    }
    return d;
  }
  const nearest = day => data.indexOf(data.reduce((a, b) => (Math.abs(b.day - day) < Math.abs(a.day - day) ? b : a)));
  scrub.oninput = () => { select(Number(scrub.value)); box.querySelector(".tip").style.display = "none"; };
  const milestoneDays = { "90": 90, "break-even": main.breakEvenDays.p50, year: main.params.workdaysPerYear, end: N };
  for (const button of $("timeline").querySelectorAll("[data-milestone]")) {
    const day = milestoneDays[button.dataset.milestone];
    button.disabled = !Number.isFinite(day) || day > N;
    button.title = button.disabled ? "Not available within this outlook" : button.dataset.milestone === "break-even" ? "Nearest sampled day to the median among futures reaching break-even" : "Jump to the nearest sampled working day";
    button.onclick = () => { select(nearest(day)); box.querySelector(".tip").style.display = "none"; };
  }
  select(timelineIndex ?? data.length - 1);
  function inspectPointer(e) {
    const rect = box.querySelector("svg").getBoundingClientRect();
    const day = (((e.clientX - rect.left) / rect.width) * W - L) / (W - L - R) * N;
    const d = select(nearest(day));
    const boxRect = box.getBoundingClientRect();
    if (e.pointerType !== "touch") showTip(box, e.clientX - boxRect.left, e.clientY - boxRect.top, `<b>Day ${d.day}</b><br>Upper 10%: ${hours(d.p90)}<br>Median: ${hours(d.p50)}<br>Lower 10%: ${hours(d.p10)}`);
  }
  hit.onpointermove = inspectPointer;
  hit.onpointerdown = e => {
    if (e.pointerType === "touch") hit.setPointerCapture(e.pointerId);
    inspectPointer(e);
  };
  hit.onpointerleave = () => { box.querySelector(".tip").style.display = "none"; };

  $("fanTable").innerHTML = `<table><tr><th>Working day</th><th>P10</th><th>Median</th><th>P90</th></tr>${data.filter((_, i) => i % 10 === 9 || i === data.length - 1)
    .map((d) => `<tr><td>${d.day}</td><td>${hours(d.p10)}</td><td>${hours(d.p50)}</td><td>${hours(d.p90)}</td></tr>`).join("")}</table>`;
}

let tornadoRows;

function tornado(rows) {
  tornadoRows = rows;
  const box = $("tornado"), W = chartWidth(box), narrow = W < 500;
  // On narrow screens each label sits above its bars instead of beside them.
  const L = narrow ? 8 : 190, R = narrow ? 8 : 22, labelH = narrow ? 19 : 0, rowH = 42 + labelH, T = 8, H = T + rows.length * rowH + 46;
  const top = rows[0];
  const maxShift = Math.max(...rows.flatMap(r => [Math.abs(r.pHi - r.base), Math.abs(r.pLo - r.base)]));
  $("sensitivity-insight").textContent = maxShift < .005 ? "None of the tested changes moves the estimated chance by a full percentage point. This does not mean other changes or combinations have no effect." : `Start with ${LABELS[top.key].toLowerCase()}: the tested lower and higher values give a ${pct(top.pLo)} and ${pct(top.pHi)} chance, versus ${pct(top.base)} in the baseline sample. This is a local sensitivity check, not a causal ranking.`;
  const deltas = rows.flatMap((r) => [r.pLo - r.base, r.pHi - r.base]);
  const m = Math.max(0.05, ...deltas.map(Math.abs));
  const pad = Math.max(46, (W-L-R)*.08);
  const x = d => L + pad + ((d+m)/(2*m))*(W-L-R-2*pad);
  const points = d => `${d>0?"+":""}${Number((d*100).toFixed(1))}`;
  const value = (key, v) => (ALL.find((f) => f[0] === key)[4] ? pct(v) : num(v));

  // The largest tested swing is visually highlighted. Direction is encoded by geometry,
  // sign and colour; the two vertically separated L/H bars never obscure each other.
  let s = `<rect x="0" y="${T}" width="${W}" height="${rowH}" rx="5" fill="var(--bg-surface-elevated)"/><line x1="${x(0)}" x2="${x(0)}" y1="${T}" y2="${H-42}" stroke="var(--chart-zero-line)" stroke-width="1.5"/>`;
  rows.forEach((r,i)=>{
    const y=T+i*rowH;
    s += narrow ? `<text x="${L}" y="${y+13}" style="font-weight:${i===0?700:500}">${LABELS[r.key]}</text>` : `<text x="${L-8}" y="${y+rowH/2+4}" text-anchor="end" style="font-weight:${i===0?700:500}">${LABELS[r.key]}</text>`;
    for (const [delta,bound,offset] of [[r.pLo-r.base,"L",5],[r.pHi-r.base,"H",23]]) {
      const x0=x(0), x1=x(delta), len=Math.abs(x1-x0), top=y+labelH+offset;
      if(len>=.5) s += `<rect class="sensitivity-bar" data-bound="${bound}" data-direction="${delta>0?"gain":"loss"}" x="${Math.min(x0,x1)}" y="${top}" width="${len}" height="12" rx="3" fill="var(--semantic-${delta>0?"gain":"loss"})"/>`;
      const anchor=delta<0?"end":"start", labelX=x1+(delta<0?-5:5);
      s += `<text class="bar-number" x="${labelX}" y="${top+10}" text-anchor="${anchor}" style="fill:var(--text-primary)">${bound} ${points(delta)}</text>`;
    }
    s += `<rect class="hit" data-i="${i}" x="0" y="${y}" width="${W}" height="${rowH}" fill="transparent"/>`;
  });
  s += `<text x="${x(-m)}" y="${H-24}" text-anchor="middle">${points(-m)} pp</text><text x="${x(0)}" y="${H-24}" text-anchor="middle">0 pp</text><text x="${x(m)}" y="${H-24}" text-anchor="middle">${points(m)} pp</text><text x="${W/2}" y="${H-6}" text-anchor="middle">Baseline ${pct(rows[0].base)} (${sampleRuns.toLocaleString("en")}-run sample)</text>`;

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
// The generated snapshot uses this exact parameter set and seed. Fail safely if defaults change.
if (Object.keys(params).every(key => params[key] === defaultMessages[0].result.params[key])) {
  for (const message of defaultMessages) applyResult(message, preset);
} else {
  run();
}
