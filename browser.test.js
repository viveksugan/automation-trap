// Real browser integration checks. Run with npm run test:browser after installing Playwright.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 5183;
const url = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ["serve.js"], { env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Server failed to start")), 10000);
    server.stdout.once("data", () => { clearTimeout(timeout); resolve(); });
    server.once("error", reject);
    server.once("exit", code => reject(new Error(`Server exited: ${code}`)));
  });
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, colorScheme: "dark" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const result = () => page.locator("#tiles").innerText();
  async function waitResult(expected) {
    await page.waitForFunction(text => !document.querySelector("#results").classList.contains("busy") &&
      document.querySelector("#tiles").textContent.includes(text), expected, { timeout: 90000 });
  }

  const workerRequests = [];
  page.on("request", r => { if (r.url().endsWith("/worker.js")) workerRequests.push(r.url()); });
  await page.goto(url);
  const theme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  const contrast = () => page.evaluate(() => {
    const lum = rgb => {
      const c = rgb.match(/[\d.]+/g).slice(0,3).map(v => Number(v)/255)
        .map(v => v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
      return .2126*c[0]+.7152*c[1]+.0722*c[2];
    };
    const a=lum(getComputedStyle(document.querySelector("#fan svg .axis-number")).fill);
    const b=lum(getComputedStyle(document.querySelector("#fan").parentElement).backgroundColor);
    return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  });
  const medianColor = () => page.locator("#fan .median-line").evaluate(el=>getComputedStyle(el).stroke);
  assert.equal(await theme(), "dark");
  assert.ok(await contrast() >= 4.5);
  assert.equal(await medianColor(), "rgb(56, 189, 248)");
  assert.equal(await page.locator("#pin-baseline").isEnabled(), true);
  assert.equal(await page.locator("#clear-baseline").isVisible(), false);
  assert.equal(await page.locator("#baseline-compare").isVisible(), false);
  assert.equal(await page.locator("#status").innerText(), "Results up to date.");
  assert.equal(workerRequests.length, 0, "default results render without running the worker");
  assert.equal(await page.locator("aside").evaluate(el => getComputedStyle(el).position), "sticky");
  console.log("PASS precomputed first paint, compact baseline toolbar, sticky controls");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  assert.equal(await theme(), "light");
  assert.ok(await contrast() >= 4.5);
  assert.equal(await medianColor(), "rgb(2, 132, 199)");
  await page.reload();
  assert.equal(await theme(), "light");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  assert.equal(await theme(), "dark");
  console.log("PASS manual light/dark toggle and persisted theme");
  await waitResult("79%");
  assert.match(await result(), /171 days/);
  await page.locator("#fan svg").waitFor();
  await page.locator("#tornado svg").waitFor({ timeout: 90000 });
  assert.match(await result(), /simulated futures recover their investment at least once/);
  assert.match(await page.locator("#result-context").innerText(), /3-year horizon.*5,000 simulated futures/);
  assert.match(await page.locator("#fan-insight").innerText(), /not guaranteed bounds/);
  assert.match(await page.locator("#sensitivity-insight").innerText(), /baseline sample/);
  await page.getByText("Model assumptions and limitations", { exact: true }).click();
  assert.ok(await page.getByText("The presets are illustrative", { exact: false }).isVisible());
  await page.getByText("Model assumptions and limitations", { exact: true }).click();
  assert.ok(await page.locator("#fan .loss-zone").isVisible());
  assert.equal(await page.locator("#fan .end-label").count(), 4);
  assert.ok(await page.locator('#tornado .sensitivity-bar[data-direction="gain"]').count() > 0);
  assert.ok(await page.locator('#tornado .sensitivity-bar[data-direction="loss"]').count() > 0);
  assert.ok(await page.locator('#tornado .bar-number').count() >= 2);
  console.log("PASS editorial chart layers, signed sensitivity bars, direct labels");
  await page.locator("#fan .hit").hover();
  assert.ok(await page.locator("#fan .tip").isVisible());
  console.log("PASS chart tooltip");
  await page.locator("#timeline-slider").press("Home");
  assert.notEqual(await page.locator("#timeline-day").innerText(), "Day 660");
  await page.locator("#timeline-slider").press("End");
  assert.equal(await page.locator("#timeline-day").innerText(), "Day 660");
  assert.equal(await page.locator("#timeline-p50").innerText(), "89 h");
  await page.getByRole("button", { name: "Day 90", exact: true }).click();
  assert.ok(Math.abs(Number((await page.locator("#timeline-day").innerText()).split(" ")[1]) - 90) <= 4);
  const cx = await page.locator("#fan .cross-median").getAttribute("cx");
  await page.getByRole("button", { name: "Year 1", exact: true }).click();
  assert.equal(await page.locator("#timeline-day").innerText(), "Day 220");
  assert.notEqual(await page.locator("#fan .cross-median").getAttribute("cx"), cx);
  await page.getByRole("button", { name: "Median break-even", exact: true }).click();
  assert.ok(Math.abs(Number((await page.locator("#timeline-day").innerText()).split(" ")[1]) - 171) <= 4);
  console.log("PASS linked milestone markers");
  console.log("PASS keyboard-controlled timeline");
  await page.getByRole("button", { name: "Pin as baseline" }).click();
  assert.equal(await page.locator("#baseline-chance").innerText(), "79%");
  assert.equal(await page.locator("#baseline-tag").innerText(), "Baseline: Personal script");
  assert.ok(await page.locator("#fan .baseline-ghost").isVisible());
  await page.locator("#slider-runsPerDay").press("End");
  await waitResult("naive answer: 16 days");
  assert.equal(await page.locator("#runsPerDay").inputValue(), "30");
  console.log("PASS synchronized slider and simulation");

  await page.getByRole("button", { name: "Monthly report" }).click();
  await waitResult("59%");
  assert.match(await result(), /220 days/);
  assert.equal(await page.locator("#baseline-chance").innerText(), "79%");
  assert.equal(await page.locator("#current-chance").innerText(), "59%");
  assert.ok(await page.locator("#fan .baseline-ghost").isVisible());
  assert.match(await page.locator("#compare-delta").innerText(), /percentage points/);
  console.log("PASS saved scenario comparison");
  assert.match(await page.locator("#scenario-note").innerText(), /twelve times a year/);
  await page.locator("#minutesPerRun").fill("240");
  await page.locator("#runsPerDay").fill("1");
  await waitResult("naive answer: 6 days");
  assert.match(await page.locator("#scenario-note").innerText(), /Custom scenario/);
  console.log("PASS preset and rapid multi-field edits");

  await page.locator("#buildP90Hours").fill("1");
  await page.waitForFunction(() => document.querySelector("#error").textContent.includes("must be at least"));
  assert.match(await result(), /naive answer: 6 days/);
  await page.getByRole("button", { name: "Personal script" }).click();
  await waitResult("79%");
  assert.equal(await page.locator("#error").innerText(), "");
  console.log("PASS invalid input and preset recovery");

  await page.locator("#tornado svg").waitFor({ timeout: 90000 });
  await page.setViewportSize({ width: 375, height: 812 });
  for (const selector of ["#fanTable", "#tornadoTable"]) {
    await page.locator(selector).locator("..").locator("summary").click();
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    "mobile page must not horizontally overflow, including expanded data tables");
  // Charts are redrawn at their on-screen width, so labels keep their size and nothing scrolls sideways.
  const chartsFit = () => ["#fan", "#tornado"].every(id => {
    const box = document.querySelector(id), svg = box.querySelector("svg");
    return svg && box.scrollWidth <= box.clientWidth + 1 &&
      Math.abs(svg.viewBox.baseVal.width - svg.getBoundingClientRect().width) <= 2;
  });
  await page.waitForFunction(chartsFit, null, { timeout: 10000 });
  assert.equal(await page.locator("#assumptions").evaluate(el => el.open), false, "assumptions start folded on a phone");
  await page.locator("#assumptions > summary").click();
  await page.getByText("Running it", { exact: true }).first().click();
  assert.ok(await page.locator("#exceptionRate").isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "expanded assumptions fit mobile");
  await page.locator("#assumptions > summary").click();
  await page.setViewportSize({ width: 320, height: 720 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "320px layout must fit");
  await page.waitForFunction(chartsFit, null, { timeout: 10000 });
  assert.ok(await page.locator("#fan svg").evaluate(svg=>[...svg.querySelectorAll(".end-label")].every(el=>{const b=el.getBBox();return b.x>=0&&b.x+b.width<=svg.viewBox.baseVal.width+1;})), "end labels must fit at 320px");
  console.log("PASS mobile layout at 375px and 320px with expanded data tables");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  assert.equal(await page.locator("#baseline-compare").isVisible(), false);
  assert.equal(await page.locator("#fan .baseline-ghost").count(), 0);
  assert.equal(await page.locator("#ghost-legend").isVisible(), false);
  console.log("PASS clearing pinned baseline and reference curve");
  assert.deepEqual(errors, [], "no uncaught browser errors");
  console.log("PASS no uncaught browser errors");
} finally {
  await browser?.close();
  server.kill();
}
