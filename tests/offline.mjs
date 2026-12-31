import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, webkit } from "playwright";
import { createTarget, encodeModel, modelHash, modelSize } from "../docs/compact.js";
import * as presets from "../docs/presets.js";

const { food } = presets;
const base = new URL(process.env.LOCAL_URL || "http://127.0.0.1:8080/");
const demo = new URL("demo.html", base).href;
const browser = process.env.BROWSER === "webkit" ? await webkit.launch() : await chromium.launch({channel: "chrome"});
try {
  const page = await browser.newPage({viewport: {width: 375, height: 812}});
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.context().on("request", request => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && (url.origin !== base.origin || /\/vendor\/.*\.js$/.test(url.pathname))) {
      errors.push("Unexpected network dependency " + url.href);
    }
  });
  page.setDefaultTimeout(12000);
  const click = selector => page.locator(selector).click();
  const result = label => page.waitForFunction(expected => document.querySelector("#label")?.textContent === expected, label);
  const more = async selector => {
    await click("#more-open");
    await click(selector);
  };
  const paste = async code => {
    await more("#read-open");
    await page.fill("#code-input", code);
    await click("#paste-load");
  };
  const dataMode = '#qr-choice [data-mode="data"]';
  const checkData = async model => {
    assert.equal(await page.getAttribute(dataMode, "aria-pressed"), "true");
    await click("#sharing .copy");
    assert.equal(await page.evaluate(() => window.copied), encodeModel(model));
    const payload = await page.locator("#large-qr").evaluate(async canvas => {
      const { scanQR } = await import("./media.js");
      const image = new Image();
      image.src = canvas.toDataURL();
      await image.decode();
      return scanQR(image);
    });
    assert.equal(payload, encodeModel(model));
    assert.match(payload, /^TQV:/);
    assert.ok(modelSize(model) <= 80 && payload.length <= 122);
  };

  // Start at Playground. Even the first visit to the classifier must work offline.
  await page.goto(new URL("playground.html", base).href);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.waitForFunction(() => document.querySelector("[data-offline-status]")?.textContent.includes("ready to scan"));
  await page.context().setOffline(true);
  for (const [selector, path] of [['a[download="TensorQR.html"]', "offline.html"], ["#food a[download]", "examples/food.png"]]) {
    const download = page.waitForEvent("download");
    await click(selector);
    assert.deepEqual(readFileSync(await (await download).path()), readFileSync("docs/" + path));
  }
  await page.goto(demo);
  await result("Curry");
  await click("header #embedded-link");
  await page.waitForURL(new URL("embedded.html", base).href);
  await page.waitForSelector('#rows [data-model="unary"]');
  await page.goto(demo);
  await result("Curry");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {value: {writeText: text => { window.copied = text; }}});
  });

  // A single +1 coefficient on mean luminance gives (luma - 96) / 64.
  // The sample photos all have nonzero luminance, so the full 255-step
  // Maybe band changes the displayed label without changing the weights.
  const weights = btoa(String.fromCharCode(0, 0, 0x90));
  const target = createTarget("Tea", 159 / 64, weights);
  await paste(encodeModel(target));
  await result("not Tea");
  await more("#create-open");
  await page.fill("[name=target]", target.name);
  await page.fill("[name=threshold]", String(target.threshold));
  await page.fill("[name=weights]", target.weights);
  await click("#creator [type=submit]");
  await checkData(target);
  await click("#share-maybe");
  await page.fill("#share-maybe-threshold", "2.5");
  assert.ok(await page.isDisabled("#download"));
  assert.ok(await page.isHidden("#large-qr"));
  await page.fill("#share-maybe-threshold", "-1.5");
  const shared = { ...target, maybeThreshold: -1.5 };
  await checkData(shared);
  const download = page.waitForEvent("download");
  await click("#download");
  const buffer = readFileSync(await (await download).path());
  await click("#sharing .close");
  await result("not Tea");
  await page.setInputFiles("#photo-file", {name: "tea.png", mimeType: "image/png", buffer});
  await result("maybe Tea");
  assert.equal(page.url(), demo + modelHash(shared));

  await paste("TQV:AAAA");
  await page.waitForSelector("#scan-error");
  assert.equal(page.url(), demo + modelHash(shared));
  await click("#reader .close");
  await paste(encodeModel(food));
  await result("Curry");
  await click("#photos [data-id=sample-10]");
  await result("Ramen");
  await more("#create-open");
  await click("#creator [type=submit]");
  await checkData(food);
  assert.deepEqual(errors, []);
  // A fresh device can open a single transferred HTML file. There is no
  // service worker, web origin, sample model or preexisting site storage.
  const html = readFileSync("docs/offline.html", "utf8");
  for (const model of Object.values(presets)) assert.ok(!html.includes(encodeModel(model)));
  const reader = await browser.newPage({ offline: true, serviceWorkers: "block" });
  reader.setDefaultTimeout(12000);
  const requests = [];
  reader.on("request", req => {
    if (/^https?:/.test(req.url()) || req.resourceType() === "script") requests.push(req.url());
  });
  reader.on("pageerror", error => errors.push(error.message));
  await reader.goto(new URL("../docs/offline.html", import.meta.url).href);
  assert.equal(await reader.textContent("#model-name"), "No model loaded");
  await reader.setInputFiles("#photo-file", "docs/examples/food.png");
  await reader.getByText("Food & drink", { exact: true }).waitFor();
  assert.match(await reader.locator("#source").evaluate(el => getComputedStyle(el, "::before").content), /open a photo/);
  await reader.setInputFiles("#photo-file", "docs/assets/sample-10.jpg");
  await reader.getByText("Ramen", { exact: true }).waitFor();
  await reader.setInputFiles("#photo-file", { name: "tea.png", mimeType: "image/png", buffer });
  await reader.getByText("maybe Tea", { exact: true }).waitFor();
  assert.equal(await reader.getAttribute("#label", "data-outcome"), "maybe");
  await reader.click("#reader summary");
  await reader.fill("#code-input", demo + modelHash(target));
  await reader.click("#paste-load");
  await reader.getByText("not Tea", { exact: true }).waitFor();
  assert.equal(await reader.getAttribute("#label", "data-outcome"), "negative");
  await reader.click("#reader summary");
  await reader.fill("#code-input", encodeModel(createTarget("Tea", -2, weights)));
  await reader.click("#paste-load");
  await reader.getByText("Tea", { exact: true }).and(reader.locator("#label")).waitFor();
  assert.equal(await reader.getAttribute("#label", "data-outcome"), "positive");
  for (const [id, negative] of [["crack", "plain"], ["bolt", "other"]]) {
    await reader.setInputFiles("#photo-file", "docs/examples/" + id + ".png");
    await reader.waitForFunction(name => document.querySelector("#model-name").textContent === name, presets[id].name);
    await reader.setInputFiles("#photo-file", "docs/assets/" + id + "-1.jpg");
    await reader.waitForFunction(name => document.querySelector("#label").textContent === name, presets[id].name);
    assert.equal(await reader.getAttribute("#label", "data-outcome"), "positive");
    await reader.setInputFiles("#photo-file", "docs/assets/" + negative + "-1.jpg");
    await reader.waitForFunction(name => document.querySelector("#label").textContent === "not " + name, presets[id].name);
  }
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log("PASS · offline startup, data-only QR, Maybe, PNG import, four classes and standalone reader");
} finally {
  await browser.close();
}
