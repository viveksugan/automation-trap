// The Automation Trap: reference simulation engine.
// Pure functions, no DOM. Works in the browser (ES module) and in Node (>=14).
// Time is in hours unless otherwise named; net results include direct costs in staff-hour equivalents.

// ---------- Random numbers ----------

// Seeded PRNG (mulberry32): same seed -> same results, so scenarios are shareable and testable.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Standard normal via Box-Muller.
function randn(rng) {
  let u = 0;
  while (u === 0) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const Z90 = 1.2815515655446004; // 90th percentile of the standard normal

// Lognormal draw given a median ("best guess") and a 90th percentile ("pessimistic").
// If p90 <= median the draw is deterministic (= median).
export function lognormalFromMedianP90(rng, median, p90) {
  if (median <= 0) return 0;
  if (!(p90 > median)) return median;
  const sigma = (Math.log(p90) - Math.log(median)) / Z90;
  return Math.exp(Math.log(median) + sigma * randn(rng));
}

// ---------- Inputs ----------

export const DEFAULTS = {
  // Horizon
  horizonYears: 3,
  workdaysPerYear: 220,

  // The manual task
  minutesPerRun: 5,          // manual time per execution
  runsPerDay: 5,             // executions per working day

  // Building it
  buildBestHours: 40,        // best-guess build effort (median)
  buildP90Hours: 80,         // pessimistic build effort (90th percentile)
  buildHoursPerDay: 2,       // hours per working day you can spend building -> go-live delay
  pNeverShips: 0.10,         // chance the build is abandoned before go-live

  // Running it
  exceptionRate: 0.10,       // share of runs the automation cannot handle (done manually)
  residualMinutesPerRun: 0.5,// checking/triggering time left per automated run
  upkeepHoursPerMonth: 0.5,  // routine care: updates, monitoring

  // Breakage
  breaksPerYear: 2,          // expected breakages per year (target system changes etc.)
  fixBestHours: 4,           // median effort to fix one breakage
  fixP90Hours: 12,           // pessimistic effort to fix one breakage
  downtimeDays: 3,           // working days the bot is down per breakage (manual work resumes)

  // Retirement
  pRetiredPerYear: 0.15,     // yearly chance the automation is retired early (process/system/owner changes)

  // Optional money view (0 = time only)
  hourlyCost: 65,            // EUR per hour of staff time
  runningCostPerYear: 0,     // licences, infrastructure (EUR/year), converted to hours via hourlyCost

  // Simulation
  runs: 5000,
  seed: 42,
};

// Validate both public simulations and direct API callers (UI constraints alone are insufficient).
export function validateParams(p) {
  for (const key of ["minutesPerRun", "runsPerDay", "buildBestHours", "buildP90Hours",
    "buildHoursPerDay", "residualMinutesPerRun", "upkeepHoursPerMonth", "breaksPerYear",
    "fixBestHours", "fixP90Hours", "downtimeDays", "hourlyCost", "runningCostPerYear"]) {
    if (!Number.isFinite(p[key]) || p[key] < 0) throw new RangeError(`${key} must be a finite nonnegative number.`);
  }
  for (const key of ["pNeverShips", "exceptionRate", "pRetiredPerYear"]) {
    if (!Number.isFinite(p[key]) || p[key] < 0 || p[key] > 1) throw new RangeError(`${key} must be between 0 and 1.`);
  }
  for (const [best, pessimistic] of [["buildBestHours", "buildP90Hours"], ["fixBestHours", "fixP90Hours"]]) {
    if (p[pessimistic] < p[best] || (p[best] === 0 && p[pessimistic] !== 0))
      throw new RangeError(`${pessimistic} must be at least ${best}; a zero median requires a zero P90.`);
  }
  if (p.runningCostPerYear > 0 && p.hourlyCost === 0)
    throw new RangeError("A positive annual running cost requires a positive hourly staff cost.");
  if (!Number.isInteger(p.downtimeDays)) throw new RangeError("Downtime must be a whole number of working days.");
  if (!Number.isInteger(p.workdaysPerYear) || p.workdaysPerYear < 1 || p.workdaysPerYear > 365)
    throw new RangeError("Working days per year must be an integer from 1 to 365.");
  if (!Number.isFinite(p.horizonYears) || p.horizonYears <= 0 || p.horizonYears > 10 || Math.round(p.horizonYears * p.workdaysPerYear) < 1)
    throw new RangeError("Horizon must include at least one working day and be at most 10 years.");
  if (!Number.isInteger(p.runs) || p.runs < 1 || p.runs > 20000)
    throw new RangeError("Simulation count must be an integer from 1 to 20,000.");
  if (!Number.isInteger(p.seed) || p.seed < 0 || p.seed > 4294967295)
    throw new RangeError("Seed must be an unsigned 32-bit integer.");
  return p;
}

// ---------- The naive (xkcd-style) answer ----------

export function naiveBreakEvenDays(p) {
  const savedPerDay = (p.minutesPerRun * p.runsPerDay) / 60;
  return savedPerDay > 0 ? p.buildBestHours / savedPerDay : Infinity;
}

// ---------- One simulated future ----------
// Returns { series: Float64Array (cumulative net hours at end of each working day),
//           breakEvenDay: number|null, shipped: boolean, retiredDay: number|null, breaks: number }

export function simulateOne(p, rng) {
  const N = Math.round(p.horizonYears * p.workdaysPerYear);
  const series = new Float64Array(N);

  const buildHours = lognormalFromMedianP90(rng, p.buildBestHours, p.buildP90Hours);
  const ships = rng() >= p.pNeverShips;
  // If it never ships, assume the build was abandoned somewhere between 30% and 100% of the way through.
  const spendHours = ships ? buildHours : buildHours * (0.3 + 0.7 * rng());

  // At most one breakage per operating day, using the Poisson probability of at least one event.
  const pBreakPerDay = 1 - Math.exp(-p.breaksPerYear / p.workdaysPerYear);
  const pRetirePerDay = 1 - Math.pow(1 - p.pRetiredPerYear, 1 / p.workdaysPerYear);
  const upkeepPerDay = (p.upkeepHoursPerMonth * 12) / p.workdaysPerYear;
  const runningPerDay = p.hourlyCost > 0 ? p.runningCostPerYear / p.hourlyCost / p.workdaysPerYear : 0;
  const savedPerRunHours = (p.minutesPerRun - p.residualMinutesPerRun) / 60;
  const savedPerDay = p.runsPerDay * (1 - p.exceptionRate) * savedPerRunHours;

  let cum = 0;
  let buildLeft = spendHours;
  let live = spendHours === 0 && ships;
  // buildHoursPerDay <= 0 means "built instantly before day 1" (the xkcd assumption).
  if (!(p.buildHoursPerDay > 0)) {
    cum = -spendHours;
    buildLeft = 0;
    live = ships;
  }
  let alive = true;      // false once retired
  let down = 0;          // remaining downtime days
  let breakEvenDay = live && spendHours === 0 ? 0 : null;
  let retiredDay = null;
  let breaks = 0;

  for (let d = 0; d < N; d++) {
    if (buildLeft > 0) {
      // Building: spend up to buildHoursPerDay. Infinite rate = built instantly on day 0.
      const spend = Math.min(buildLeft, p.buildHoursPerDay);
      cum -= spend;
      buildLeft -= spend;
      if (buildLeft <= 1e-9 && ships) live = true;
      // Savings start the day after go-live (go-live day is spent finishing the build).
    } else if (live && alive) {
      if (rng() < pRetirePerDay) {
        alive = false;
        retiredDay = d;
      } else {
        cum -= upkeepPerDay + runningPerDay;
        if (down > 0) {
          down--; // bot is down: task is done manually, nothing saved
        } else {
          cum += savedPerDay;
          if (rng() < pBreakPerDay) {
            breaks++;
            cum -= lognormalFromMedianP90(rng, p.fixBestHours, p.fixP90Hours);
            down = p.downtimeDays;
          }
        }
      }
    }
    series[d] = cum;
    // Break-even = first working day (counted from the start of the build) where net time is >= 0.
    if (breakEvenDay === null && live && cum >= -1e-9) breakEvenDay = d + 1;
  }
  return { series, breakEvenDay, shipped: live, willShip: ships, abandoned: !ships && buildLeft <= 1e-9, building: buildLeft > 1e-9, retiredDay, breaks };
}

// ---------- Many futures ----------

function quantile(sorted, q) {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function simulate(params = {}) {
  const p = validateParams({ ...DEFAULTS, ...params });
  const rng = mulberry32(p.seed);
  const N = Math.round(p.horizonYears * p.workdaysPerYear);
  const step = Math.max(1, Math.round(N / 150)); // keep ~150 points for the fan chart
  const sampleDays = [];
  for (let d = step - 1; d < N; d += step) sampleDays.push(d);
  if (sampleDays[sampleDays.length - 1] !== N - 1) sampleDays.push(N - 1);

  const atSample = sampleDays.map(() => new Float64Array(p.runs));
  const finals = new Float64Array(p.runs);
  const breakEvens = [];
  let endProfitable = 0;
  let reachedButEndedNegative = 0;
  let shipped = 0;
  let willShip = 0;
  let abandoned = 0;
  let building = 0;
  let retired = 0;
  let totalBreaks = 0;

  for (let r = 0; r < p.runs; r++) {
    const res = simulateOne(p, rng);
    sampleDays.forEach((d, i) => { atSample[i][r] = res.series[d]; });
    finals[r] = res.series[N - 1];
    if (res.breakEvenDay !== null) breakEvens.push(res.breakEvenDay);
    if (res.series[N - 1] > 0) endProfitable++;
    if (res.breakEvenDay !== null && res.series[N - 1] < 0) reachedButEndedNegative++;
    if (res.shipped) shipped++;
    if (res.willShip) willShip++;
    if (res.abandoned) abandoned++;
    if (res.building) building++;
    if (res.retiredDay !== null) retired++;
    totalBreaks += res.breaks;
  }

  const fan = sampleDays.map((d, i) => {
    const s = Array.from(atSample[i]).sort((a, b) => a - b);
    return { day: d + 1, p10: quantile(s, 0.1), p50: quantile(s, 0.5), p90: quantile(s, 0.9) };
  });
  const finalSorted = Array.from(finals).sort((a, b) => a - b);
  const beSorted = breakEvens.slice().sort((a, b) => a - b);

  return {
    params: p,
    horizonDays: N,
    naiveBreakEvenDays: naiveBreakEvenDays(p),
    pBreakEven: breakEvens.length / p.runs,           // ever reaches net >= 0 within the horizon
    pEndProfitable: endProfitable / p.runs,           // net > 0 on the last day of the horizon
    pReachedButEndedNegative: reachedButEndedNegative / p.runs,
    // Conditional on reaching break-even; NaN when no run does (show "-" in the UI).
    breakEvenDays: { p10: quantile(beSorted, 0.1), p50: quantile(beSorted, 0.5), p90: quantile(beSorted, 0.9) },
    netHoursAtHorizon: { p10: quantile(finalSorted, 0.1), p50: quantile(finalSorted, 0.5), p90: quantile(finalSorted, 0.9) },
    pShipped: shipped / p.runs, // reached go-live within horizon, even if later retired
    pWillShip: willShip / p.runs, // sampled eventual success
    pAbandoned: abandoned / p.runs,
    pStillBuilding: building / p.runs,
    pRetiredInHorizon: retired / p.runs,
    meanBreaks: totalBreaks / p.runs,
    fan,
  };
}

// ---------- Where the gap comes from ----------
// Compares three scenarios; differences are descriptive, not causal attributions.

export function gapBreakdown(params = {}) {
  const p = { ...DEFAULTS, ...params };
  const calendarOnly = simulate({
    ...p, runs: 1, buildP90Hours: p.buildBestHours, pNeverShips: 0, exceptionRate: 0,
    residualMinutesPerRun: 0, upkeepHoursPerMonth: 0, breaksPerYear: 0, pRetiredPerYear: 0, runningCostPerYear: 0,
  }).breakEvenDays.p50;
  const full = simulate(p).breakEvenDays.p50;
  const naive = naiveBreakEvenDays(p);
  return { naive, calendarOnly, full, fromCalendar: calendarOnly - naive, fromRisk: full - calendarOnly };
}

// ---------- Inverse question ----------
// Smallest runsPerDay that reaches a target chance of breaking even (bisection; same seed = common random numbers).

export function minRunsPerDayFor(target, params = {}, { lo = 0.01, hi = 1000, runs = 2000, iters = 25 } = {}) {
  const base = validateParams({ ...DEFAULTS, ...params, runs });
  if (!Number.isFinite(target) || target < 0 || target > 1 || !(lo > 0 && hi >= lo)) throw new RangeError("Invalid inverse search bounds or target.");
  if (target > 1 - base.pNeverShips) return null;
  const ok = (x) => simulate({ ...base, runsPerDay: x }).pBreakEven >= target;
  if (!ok(hi)) return null; // not reached within the search range
  if (ok(lo)) return lo;
  for (let i = 0; i < iters; i++) {
    const mid = Math.sqrt(lo * hi); // geometric bisection: frequency spans orders of magnitude
    if (ok(mid)) hi = mid; else lo = mid;
  }
  return hi;
}

// ---------- Sensitivity (tornado) ----------
// Moves one input at a time to a "low" and "high" value and reports the change in P(break-even).

export function sensitivity(params = {}, ranges, runs = 2000) {
  const base = { ...DEFAULTS, ...params, runs };
  const baseP = simulate(base).pBreakEven;
  return Object.entries(ranges)
    .map(([key, [lo, hi]]) => {
      const pLo = simulate({ ...base, [key]: lo }).pBreakEven;
      const pHi = simulate({ ...base, [key]: hi }).pBreakEven;
      return { key, lo, hi, pLo, pHi, swing: Math.abs(pHi - pLo) };
    })
    .sort((a, b) => b.swing - a.swing)
    .map((row) => ({ ...row, base: baseP }));
}
