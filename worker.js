// Runs the simulation off the main thread so typing stays smooth.
import { simulate, gapBreakdown, minRunsPerDayFor, sensitivity } from "./engine.js";

function ranges(p) {
  const times = (v, f, max = Infinity) => Math.min(v * f, max);
  return {
    runsPerDay: [times(p.runsPerDay, 0.5), times(p.runsPerDay, 2)],
    minutesPerRun: [times(p.minutesPerRun, 0.5), times(p.minutesPerRun, 1.5)],
    // The best guess cannot exceed the pessimistic value.
    buildBestHours: [times(p.buildBestHours, 0.5), times(p.buildBestHours, 1.5, p.buildP90Hours)],
    pNeverShips: [0, times(p.pNeverShips, 2, 1)],
    exceptionRate: [0, times(p.exceptionRate, 2, 1)],
    breaksPerYear: [0, times(p.breaksPerYear, 2)],
    pRetiredPerYear: [0, times(p.pRetiredPerYear, 2, 1)],
    upkeepHoursPerMonth: [0, times(p.upkeepHoursPerMonth, 2)],
  };
}

onmessage = ({ data: p }) => {
  postMessage({ type: "main", result: simulate(p) });
  postMessage({ type: "gap", result: gapBreakdown(p) });
  postMessage({ type: "need", result: minRunsPerDayFor(0.8, p) });
  const runs = Math.min(p.runs, 2000);
  postMessage({ type: "sensitivity", result: sensitivity(p, ranges(p), runs), runs });
};
