# The Automation Trap

**Automation ≠ Efficiency.**

How likely is it that an automation ever pays back the time put into it, and when?

The usual answer is one confident number: build time divided by time saved per day. The Automation Trap runs thousands of possible futures instead, with build overruns, exceptions, breakages, downtime and early retirement included, and reports a probability and a spread of outcomes.

> Run `npm start` for the interactive page. It runs entirely in your browser.

## The headline example

A task takes 5 minutes, five times a working day. Automating it is estimated at 40 hours.

| | Answer |
| --- | --- |
| Naive calculation | Pays back after **96 working days** |
| Simulation, under the default assumptions | **79%** of 5,000 simulated futures reach break-even within 3 years, after a median of **171 working days** among those that do; 1 in 10 ends the 3 years 27 hours or more in the red |

Of the 75 extra days, 20 come simply from building at 2 hours a day. The other 55 come from the risks.

These figures are conditional on the inputs. The simulation carries the uncertainty in your assumptions through to the result; it does not prove the assumptions right.

## Presets

Each preset changes a few inputs from the defaults (see `presets.js`). Results from `npm run presets` (5,000 runs, seed 42, 3-year horizon):

| Preset | Naive break-even | Chance of breaking even | Median break-even | Net hours after 3 years (P10 / median / P90) |
| --- | --- | --- | --- | --- |
| Personal script | 96 days | 79% | 171 days | −27 / 89 / 145 |
| RPA bot on a supplier portal | 40 days | 75% | 103 days | −64 / 401 / 619 |
| Monthly report | 220 days | 59% | 231 days | −33 / 8 / 43 |
| LLM document processing | 15 days | 71% | 56 days | −52 / 537 / 981 |

Two patterns stand out. Automating 80% of the runs in the LLM preset saves only half the time, because a fifth still go to a person and every automated run needs a 3-minute check. And for the RPA and LLM presets, no task frequency can reach an 80% chance of breaking even: the 20–25% chance that the project never ships caps it.

## How the model works

Each run simulates one future, one working day at a time, and tracks cumulative net hours (time saved minus time spent):

- **Building:** build effort is drawn from a lognormal distribution set by a best guess and a pessimistic (90th percentile) value, and spent at a fixed number of hours per day. Some projects are abandoned before go-live.
- **Live:** each day saves the manual time of the runs the automation handles, minus a residual check per run, routine upkeep and any running costs.
- **Down:** breakages arrive as a Poisson process. Each costs a fix (also lognormal) and a few days of manual work.
- **Retired:** a yearly chance of early retirement stops both savings and costs.

With every risk switched off, the engine reproduces the naive formula exactly (96 days). Every difference on the page comes from an assumption you can see and change.

Hours saved are reclaimed capacity, not cash. The optional euro view converts them at a staff cost and labels the result as capacity value.

## Run it

Requires Node.js 18 or later. No dependencies.

```sh
npm start         # interactive page at http://localhost:5173
npm test          # 18 tests
npm run presets   # results for the four presets
```

The engine (`engine.js`) is plain JavaScript with no DOM access, so the same file runs in Node and in the browser:

```js
import { simulate } from "./engine.js";

const r = simulate({ minutesPerRun: 5, runsPerDay: 5, buildBestHours: 40 });
console.log(r.pBreakEven, r.breakEvenDays.p50);
```

Results are reproducible: the same inputs and seed always give the same numbers.

## Limitations

- The defaults are illustrative, not measured. The results are only as good as the inputs.
- Breakage, retirement and abandonment are modelled as independent of each other and of build overruns.
- Benefits other than time (fewer errors, faster turnaround, happier staff) are not modelled.

## Part of a series

Small tools that question how we measure work. See also [The Green Dot Paradox](https://github.com/viveksugan/keep-teams-active): Activity ≠ Productivity.

## License

[MIT](LICENSE)
