// Prints the results for each preset. Run with: npm run presets
import { simulate, gapBreakdown, minRunsPerDayFor } from "./engine.js";
import { PRESETS } from "./presets.js";

const days = (x) => (Number.isFinite(x) ? `${Math.round(x)} days` : "-");
const pct = (x) => `${Math.round(x * 100)}%`;
const hrs = (x) => (Number.isFinite(x) ? `${Math.round(x)}` : "-");

for (const [name, p] of Object.entries(PRESETS)) {
  const r = simulate(p);
  const g = gapBreakdown(p);
  const need = minRunsPerDayFor(0.8, p);
  console.log(`\n${name}`);
  console.log(`  Naive break-even:            ${days(r.naiveBreakEvenDays)}`);
  console.log(`  Build calendar alone:        ${days(g.calendarOnly)}`);
  console.log(`  Chance of reaching break-even within ${r.params.horizonYears} years: ${pct(r.pBreakEven)}`);
  console.log(`  Chance of ending ahead:      ${pct(r.pEndProfitable)}`);
  console.log(`  Median break-even (if reached): ${days(r.breakEvenDays.p50)}`);
  console.log(`  Net staff-hour equivalents at horizon, P10 / median / P90: ${hrs(r.netHoursAtHorizon.p10)} / ${hrs(r.netHoursAtHorizon.p50)} / ${hrs(r.netHoursAtHorizon.p90)}`);
  console.log(`  Runs per day for an 80% chance: ${need === null ? "target not reached" : need.toFixed(2)} (now ${(p.runsPerDay ?? 5).toFixed(2)})`);
}
