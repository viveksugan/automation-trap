// Run with: npm test  (or: node engine.test.js)
import assert from "node:assert/strict";
import { simulate, mulberry32, lognormalFromMedianP90, naiveBreakEvenDays, DEFAULTS, gapBreakdown, minRunsPerDayFor } from "./engine.js";

const NO_RISK = {
  buildP90Hours: 40, buildHoursPerDay: 0, pNeverShips: 0, exceptionRate: 0,
  residualMinutesPerRun: 0, upkeepHoursPerMonth: 0, breaksPerYear: 0, pRetiredPerYear: 0,
  runningCostPerYear: 0, runs: 200,
};

let n = 0;
function test(name, fn) { fn(); n++; console.log("ok -", name); }

test("naive formula gives 96 days for 40 h build, 5 min x 5/day", () => {
  assert.equal(naiveBreakEvenDays(DEFAULTS), 96);
});

test("with every risk switched off, the simulation reproduces the naive answer exactly", () => {
  const r = simulate(NO_RISK);
  assert.equal(r.pBreakEven, 1);
  assert.equal(r.breakEvenDays.p10, 96);
  assert.equal(r.breakEvenDays.p90, 96);
});

test("same seed gives identical results; different seed differs", () => {
  const a = simulate({ runs: 500, seed: 7 });
  const b = simulate({ runs: 500, seed: 7 });
  const c = simulate({ runs: 500, seed: 8 });
  assert.deepEqual(a.netHoursAtHorizon, b.netHoursAtHorizon);
  assert.notDeepEqual(a.netHoursAtHorizon, c.netHoursAtHorizon);
});

test("a project that never ships never breaks even", () => {
  const r = simulate({ pNeverShips: 1, runs: 500 });
  assert.equal(r.pBreakEven, 0);
  assert.ok(r.netHoursAtHorizon.p90 < 0);
});

test("lognormal draw matches the requested median and 90th percentile", () => {
  const rng = mulberry32(1);
  const xs = Array.from({ length: 200000 }, () => lognormalFromMedianP90(rng, 40, 80)).sort((a, b) => a - b);
  const med = xs[Math.floor(xs.length * 0.5)];
  const p90 = xs[Math.floor(xs.length * 0.9)];
  assert.ok(Math.abs(med - 40) < 0.5, `median ${med}`);
  assert.ok(Math.abs(p90 - 80) < 1.0, `p90 ${p90}`);
});

test("more breakage lowers the chance of breaking even", () => {
  const lo = simulate({ breaksPerYear: 0, runs: 3000 }).pBreakEven;
  const hi = simulate({ breaksPerYear: 8, runs: 3000 }).pBreakEven;
  assert.ok(hi < lo, `${hi} !< ${lo}`);
});

test("yearly retirement rate is respected (no other risks)", () => {
  // Retirement starts at go-live (instant build), so over 3 years: 1 - 0.85^3 = 0.386
  const r = simulate({ ...NO_RISK, pRetiredPerYear: 0.15, runs: 20000 });
  assert.ok(Math.abs(r.pRetiredInHorizon - (1 - 0.85 ** 3)) < 0.015, `${r.pRetiredInHorizon}`);
});

test("mean number of breakages is close to breaksPerYear x live years", () => {
  const r = simulate({ ...NO_RISK, breaksPerYear: 2, downtimeDays: 0, runs: 5000 });
  assert.ok(Math.abs(r.meanBreaks - 6) < 0.15, `${r.meanBreaks}`);
});

test("fan chart is ordered p10 <= p50 <= p90 everywhere", () => {
  const r = simulate({ runs: 1000 });
  for (const pt of r.fan) assert.ok(pt.p10 <= pt.p50 && pt.p50 <= pt.p90);
});


test("100% exception rate: nothing is saved, never breaks even", () => {
  const r = simulate({ exceptionRate: 1, runs: 500 });
  assert.equal(r.pBreakEven, 0);
});

test("residual time equal to manual time: nothing is saved", () => {
  const r = simulate({ residualMinutesPerRun: 5, runs: 500 });
  assert.equal(r.pBreakEven, 0);
});

test("retired right after go-live: build cost is never recovered", () => {
  const r = simulate({ pRetiredPerYear: 1, runs: 500 });
  assert.equal(r.pBreakEven, 0);
});

test("costly repairs: some runs reach break-even and still end in the red", () => {
  const r = simulate({ breaksPerYear: 6, fixBestHours: 30, fixP90Hours: 60, runsPerDay: 20, runs: 3000 });
  assert.ok(r.pReachedButEndedNegative > 0);
  assert.ok(r.pEndProfitable < r.pBreakEven);
});

test("no run breaks even: conditional break-even statistics are NaN (show '-')", () => {
  const r = simulate({ pNeverShips: 1, runs: 200 });
  assert.ok(Number.isNaN(r.breakEvenDays.p50));
});

test("more runs converge: 2,000 vs 20,000 runs agree within 2 percentage points", () => {
  const a = simulate({ runs: 2000, seed: 3 }).pBreakEven;
  const b = simulate({ runs: 20000, seed: 4 }).pBreakEven;
  assert.ok(Math.abs(a - b) < 0.02, `${a} vs ${b}`);
});

test("more upkeep lowers the median net benefit", () => {
  const lo = simulate({ upkeepHoursPerMonth: 0, runs: 2000 }).netHoursAtHorizon.p50;
  const hi = simulate({ upkeepHoursPerMonth: 4, runs: 2000 }).netHoursAtHorizon.p50;
  assert.ok(hi < lo);
});

test("gap breakdown: build calendar adds exactly 40 h / 2 h per day = 20 days", () => {
  const g = gapBreakdown();
  assert.equal(g.naive, 96);
  assert.equal(g.calendarOnly, 116);
  assert.equal(g.fromCalendar, 20);
});

test("inverse question: minimum runs per day meets the target, and a bit less does not", () => {
  const x = minRunsPerDayFor(0.8, {}, { runs: 2000 });
  assert.ok(simulate({ runsPerDay: x, runs: 2000 }).pBreakEven >= 0.8);
  assert.ok(simulate({ runsPerDay: x * 0.9, runs: 2000 }).pBreakEven < 0.8);
  assert.equal(minRunsPerDayFor(0.95, { pNeverShips: 0.1 }), null); // capped by the 10% that never ship
});

test("zero build effort goes live on day zero", () => {
  const r = simulate({ ...NO_RISK, buildBestHours: 0, buildP90Hours: 0, buildHoursPerDay: 2 });
  assert.equal(r.pShipped, 1);
  assert.equal(r.pBreakEven, 1);
  assert.equal(r.breakEvenDays.p50, 0);
  assert.ok(r.netHoursAtHorizon.p50 > 0);
});

test("incomplete builds are not counted as shipped", () => {
  const r = simulate({ ...NO_RISK, horizonYears: 1, buildBestHours: 1000, buildP90Hours: 1000, buildHoursPerDay: 1 });
  assert.equal(r.pShipped, 0);
  assert.equal(r.pWillShip, 1);
  assert.equal(r.pStillBuilding, 1);
  assert.equal(r.pAbandoned, 0);
});

test("abandoned projects are distinct from still-building projects", () => {
  const r = simulate({ ...NO_RISK, pNeverShips: 1 });
  assert.equal(r.pShipped, 0);
  assert.equal(r.pAbandoned, 1);
  assert.equal(r.pStillBuilding, 0);
});

test("invalid inputs and silent loss of running costs are rejected", () => {
  for (const p of [{hourlyCost: 0, runningCostPerYear: 1}, {runs: 0}, {seed: 1.5},
    {exceptionRate: 1.1}, {horizonYears: 0}, {buildP90Hours: 20}, {fixBestHours: 0},
    {runsPerDay: NaN}, {workdaysPerYear: 0}]) assert.throws(() => simulate(p), RangeError);
});

test("inverse search returns its lower bound when it already meets the target", () => {
  assert.equal(minRunsPerDayFor(0, NO_RISK, {lo: 0.1, hi: 1, runs: 10}), 0.1);
});

console.log(`\n${n} tests passed\n`);
