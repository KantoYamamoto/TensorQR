import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, webkit } from "playwright";
import { createTarget, encodeModel } from "../docs/model.js";
import { food } from "../docs/samples.js";

const base = new URL(process.env.LOCAL_URL || "http://127.0.0.1:8080/");
const demo = new URL("demo.html", base).href;
const browser = process.env.BROWSER === "webkit" ? await webkit.launch() : await chromium.launch({channel: "chrome"});
try {
  const page = await browser.newPage({viewport: {width: 375, height: 812}});
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.context().on("request", request => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && (url.origin !== base.origin || url.pathname.includes("/vendor/mobile/"))) {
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
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {value: {writeText: text => { window.copied = text; }}});
  });

  // A previously unseen tensor with zero weights scores exactly zero on every photo.
  const target = createTarget("Tea", 0.1, Array(450).fill(0));
  await paste(encodeModel(target));
  await result("not Tea");
  await more("#create-open");
  await page.fill("[name=target]", target.name);
  await page.fill("[name=threshold]", String(target.threshold));
  await page.fill("[name=weights]", target.weights);
  await click("#creator [type=submit]");
  await checkData(target);
  await click("#share-maybe");
  await page.fill("#share-maybe-threshold", "0.2");
  assert.ok(await page.isDisabled("#download"));
  assert.ok(await page.isHidden("#large-qr"));
  await page.fill("#share-maybe-threshold", "-0.2");
  const shared = { ...target, maybeThreshold: -0.2 };
  await checkData(shared);
  const download = page.waitForEvent("download");
  await click("#download");
  const buffer = readFileSync(await (await download).path());
  await click("#sharing .close");
  await result("not Tea");
  await page.setInputFiles("#photo-file", {name: "tea.png", mimeType: "image/png", buffer});
  await result("maybe Tea");
  assert.equal(page.url(), demo + "#" + encodeModel(shared));

  await paste("TQR4:AAAA");
  await page.waitForSelector("#scan-error");
  assert.equal(page.url(), demo + "#" + encodeModel(shared));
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
  const reader = await browser.newPage({ offline: true, serviceWorkers: "block" });
  const requests = [];
  reader.on("request", req => { if (/^https?:/.test(req.url())) requests.push(req.url()); });
  reader.on("pageerror", error => errors.push(error.message));
  await reader.goto(new URL("../docs/offline.html", import.meta.url).href);
  await reader.setInputFiles("#photo-file", "docs/examples/food.png");
  await reader.getByText("Food & drink", { exact: true }).waitFor();
  await reader.setInputFiles("#photo-file", "docs/assets/sample-10.jpg");
  await reader.getByText("Ramen", { exact: true }).waitFor();
  await reader.setInputFiles("#photo-file", { name: "tea.png", mimeType: "image/png", buffer });
  await reader.getByText("maybe Tea", { exact: true }).waitFor();
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log("PASS · offline startup, data-only QR, Maybe, PNG import, four classes and standalone reader");
} finally {
  await browser.close();
}
