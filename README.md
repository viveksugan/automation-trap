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

With build scheduling alone the deterministic estimate is 116 days; with the full model the conditional median is 171 days. These scenario comparisons are not causal attributions: the full-model median excludes futures that never reach break-even.

These figures are conditional on the inputs. The simulation carries the uncertainty in your assumptions through to the result; it does not prove the assumptions right.

## Explore the interactive dashboard

Choose an example scenario, then edit the task frequency, effort and planning horizon. Additional assumptions are grouped by development, operation, costs and simulation settings. The outlook explains how many simulated futures recover their investment, how long successful futures take, and how much capacity is gained or lost. Compare the simple estimate with the full model, then use the sensitivity chart to decide which assumptions deserve better evidence. All results update automatically after valid edits. Drag sliders to explore core assumptions, save any current outlook as a baseline for comparison with another scenario, and scrub the chart timeline to inspect the outcome range at a chosen working day. The light/dark theme switch remembers your preference on the device; the pinned baseline lasts for the current page session. When pinned, its median trajectory is shown as a dashed line over the common observed working days. The timeline milestone buttons select the nearest sampled day. The initial default outlook is generated from the same analysis pipeline and seed; run `npm run generate:default` after changing the model or defaults. Tests check that the snapshot still matches the model. The editorial chart palette uses sky-blue for the simulated median, amber for the simple break-even estimate, slate for a pinned baseline, and signed emerald/coral bars for positive/negative changes in sensitivity. Low/high input bounds are separately labeled L/H; the shaded fan band describes pointwise simulated outcomes, not a confidence interval. The custom SVG charts resize to their containers and require no charting dependency or external font request.

## Presets

Each preset changes a few inputs from the defaults (see `presets.js`). Results from `npm run presets` (5,000 runs, seed 42, 3-year horizon):

| Preset | Naive break-even | Chance of breaking even | Median break-even | Net staff-hour equivalents after 3 years (P10 / median / P90) |
| --- | --- | --- | --- | --- |
| Personal script | 96 days | 79% | 171 days | −27 / 89 / 145 |
| RPA bot on a supplier portal | 40 days | 75% | 103 days | −64 / 401 / 619 |
| Monthly report | 220 days | 59% | 231 days | −33 / 8 / 43 |
| LLM document processing | 15 days | 71% | 56 days | −52 / 537 / 981 |

Two patterns stand out. Automating 80% of the runs in the LLM preset saves only half the time, because a fifth still go to a person and every automated run needs a 3-minute check. And for the RPA and LLM presets, the search does not reach an 80% chance of breaking even at up to 1,000 runs per day. Abandonment caps the theoretical probability at 80% and 75%, respectively.

## How the model works

Each run simulates one future, one working day at a time, and tracks cumulative net staff-hour equivalents (time saved minus time spent, less direct running costs divided by hourly staff cost):

- **Building:** build effort is drawn from a lognormal distribution set by a best guess and a pessimistic (90th percentile) value, and spent at a fixed number of hours per day. Some projects are abandoned before go-live.
- **Live:** each day saves the manual time of the runs the automation handles, minus a residual check per run, routine upkeep and any running costs.
- **Down:** breakages are sampled once per operational day using the Poisson probability of at least one event. Each costs a fix (also lognormal) and a few days of manual work.
- **Retired:** a yearly chance of early retirement stops both savings and costs.

With every risk switched off, the engine reproduces the naive formula exactly (96 days). Every difference on the page comes from an assumption you can see and change.

Hours saved are reclaimed capacity, not cash. Where annual running costs are nonzero, the net hours metric includes those costs as staff-hour equivalents, not literal hours saved. The euro view values capacity at the supplied hourly staff cost and subtracts direct costs; it is not realised cash savings. Positive running costs require a positive hourly staff cost.

## Run it

Requires Node.js 18 or later. No dependencies.

```sh
npm start         # interactive page at http://localhost:5173
npm test          # automated tests
npm run presets   # results for the four presets
```

For the optional browser regression suite (also run in GitHub Actions):

```sh
npm install --no-save --package-lock=false playwright@1.58.2
npx playwright install chromium
npm run test:browser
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
