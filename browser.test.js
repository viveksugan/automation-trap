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
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const result = () => page.locator("#tiles").innerText();
  async function waitResult(expected) {
    await page.waitForFunction(text => !document.querySelector("#results").classList.contains("busy") &&
      document.querySelector("#tiles").textContent.includes(text), expected, { timeout: 90000 });
  }

  await page.goto(url);
  await waitResult("79%");
  assert.match(await result(), /171 days/);
  await page.locator("#fan svg").waitFor();
  await page.locator("#tornado svg").waitFor({ timeout: 90000 });
  console.log("PASS default results, fan and sensitivity charts");
  await page.locator("#fan .hit").hover();
  assert.ok(await page.locator("#fan .tip").isVisible());
  console.log("PASS chart tooltip");

  await page.getByRole("button", { name: "Monthly report" }).click();
  await waitResult("59%");
  assert.match(await result(), /220 days/);
  await page.locator("#minutesPerRun").fill("240");
  await page.locator("#runsPerDay").fill("1");
  await waitResult("naive answer: 6 days");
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
  await page.setViewportSize({ width: 320, height: 720 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "320px layout must fit");
  await page.waitForFunction(chartsFit, null, { timeout: 10000 });
  console.log("PASS mobile layout at 375px and 320px with expanded data tables");
  assert.deepEqual(errors, [], "no uncaught browser errors");
  console.log("PASS no uncaught browser errors");
} finally {
  await browser?.close();
  server.kill();
}
