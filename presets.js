// Ready-made scenarios. Each changes only the inputs listed; everything else uses DEFAULTS from engine.js.
export const PRESETS = {
  "Personal script": {},
  "RPA bot on a supplier portal": {
    minutesPerRun: 6, runsPerDay: 20,
    buildBestHours: 80, buildP90Hours: 200, buildHoursPerDay: 3, pNeverShips: 0.2,
    exceptionRate: 0.15, residualMinutesPerRun: 0.5, upkeepHoursPerMonth: 2,
    breaksPerYear: 4, fixBestHours: 6, fixP90Hours: 20, downtimeDays: 3,
    pRetiredPerYear: 0.15, runningCostPerYear: 3000, hourlyCost: 65,
  },
  "Monthly report": {
    minutesPerRun: 120, runsPerDay: 12 / 220,
    buildBestHours: 24, buildP90Hours: 60, buildHoursPerDay: 2, pNeverShips: 0.1,
    exceptionRate: 0, residualMinutesPerRun: 10, upkeepHoursPerMonth: 0,
    breaksPerYear: 1, fixBestHours: 3, fixP90Hours: 8, downtimeDays: 0,
    pRetiredPerYear: 0.2,
  },
  "LLM document processing": {
    minutesPerRun: 8, runsPerDay: 30,
    buildBestHours: 60, buildP90Hours: 160, buildHoursPerDay: 3, pNeverShips: 0.25,
    exceptionRate: 0.2, residualMinutesPerRun: 3, upkeepHoursPerMonth: 3,
    breaksPerYear: 3, fixBestHours: 4, fixP90Hours: 12, downtimeDays: 1,
    pRetiredPerYear: 0.2, runningCostPerYear: 2400, hourlyCost: 65,
  },
};
