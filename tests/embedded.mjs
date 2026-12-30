import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";

const base = new URL(process.env.LOCAL_URL || "http://127.0.0.1:8080/");
const url = new URL("embedded.html", base).href;
const asset = path => fileURLToPath(new URL("../docs/" + path, import.meta.url));
const models = JSON.parse(readFileSync(asset("embedded/models.json"), "utf8"));
const ids = ["current", "unary", "packed", "folded", "tiny"];
assert.deepEqual(models.map(row => row.id).sort(), ids.toSorted());

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? { channel: "chrome" } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.context().on("request", request => {
      const target = new URL(request.url());
      if (/^https?:$/.test(target.protocol) && target.origin !== base.origin) {
        errors.push("Unexpected external request " + target.href);
      }
    });

    const row = id => page.locator(`#rows button[data-model="${id}"]`);
    const selected = async id => {
      await page.locator(`#rows button[data-model="${id}"][aria-pressed="true"]`).waitFor();
      assert.equal(await page.locator('#rows button[aria-pressed="true"]').count(), 1);
    };
    const prediction = label => page.waitForFunction(expected =>
      document.querySelector("#pick")?.textContent.trim() === expected, label);
    const download = async (selector, extension) => {
      const [file] = await Promise.all([page.waitForEvent("download"), page.click(selector)]);
      assert.ok(file.suggestedFilename().endsWith(extension));
      return readFileSync(await file.path());
    };

    await page.goto(url);
    await prediction("Curry");
    assert.equal(await page.title(), "TensorQR Embedded");
    assert.equal(await page.innerText("h1"), "TensorQR Embedded");
    assert.equal(await page.locator("#rows button[data-model]").count(), ids.length);
    await selected("unary");
    assert.deepEqual(await page.locator("#copies option").evaluateAll(options =>
      options.map(option => Number(option.value))), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(await page.inputValue("#copies"), "1");
    assert.match(await page.innerText("#stats"), /1,016 B/);
    await page.selectOption("#copies", "5");
    assert.match(await page.innerText("#stats"), /1,336 B/);
    await page.selectOption("#copies", "1");

    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.context().setOffline(true);
    await page.reload();
    await prediction("Curry");
    await selected("unary");
    for (const width of [320, 375, 700, 768, 1024]) {
      await page.setViewportSize({ width, height: 840 });
      await page.waitForFunction(w => innerWidth === w, width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        "Horizontal overflow at " + width + " px");
    }

    await page.setInputFiles("#file", asset("assets/sample-10.jpg"));
    await prediction("Ramen");
    await page.locator("#sample button").first().click();
    await prediction("Curry");

    // An unrelated QR must leave the current model intact.
    await page.setInputFiles("#read", asset("examples/hotdog.png"));
    await page.waitForFunction(() => document.querySelector("#msg")?.textContent.trim());
    await selected("unary");

    for (const { id, model } of models) {
      await row(id).click();
      await selected(id);
      const png = await download("#download", ".png");
      // Force the reader to switch models even when the prediction stays the same.
      const other = id === "unary" ? "current" : "unary";
      await row(other).click();
      await selected(other);
      await page.setInputFiles("#read", { name: "model.png", mimeType: "image/png", buffer: png });
      await selected(id);
      assert.equal((await page.textContent("#msg")).trim(), "");
      assert.deepEqual(await download("#raw", ".bin"), Buffer.from(model, "base64"), id);
    }
    assert.deepEqual(errors, []);
    console.log(engine.name(), "Embedded · offline reload, layout, Flash totals, photos and five QR round trips OK");
  } finally {
    await browser.close();
  }
}
