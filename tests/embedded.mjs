import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";

const base = new URL(process.env.LOCAL_URL || "http://127.0.0.1:8080/");
const url = new URL("embedded.html", base).href;
const asset = path => fileURLToPath(new URL("../docs/" + path, import.meta.url));
const models = JSON.parse(readFileSync(asset("embedded/models.json"), "utf8"));
const ids = ["current", "unary", "packed", "folded", "tiny",
  "banana-web", "banana-linear", "banana-one", "banana-int",
  "crack-cnn", "bolt-cnn", "crack-edge", "bolt-edge", "crack-lines", "bolt-rings",
  "crack-diagonal", "bolt-strips", "crack-bands", "bolt-bands",
  "crack-slant", "bolt-tint", "crack-recall", "bolt-axis", "crack-center", "bolt-center", "crack-stream"];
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
    assert.equal(await page.locator("#rows button[data-model]").count(), 5);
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

    const task = name => page.click(`#targets button[data-target="${name}"]`);
    await task("banana");
    await selected("banana-web");
    assert.equal(await page.locator("#rows button[data-model]").count(), 4);
    assert.ok(page.url().endsWith("#banana"));
    await prediction("Banana");
    assert.match(await page.innerText("#stats"), /712 B Flash/);
    assert.match(await page.innerText("#stats"), /210\/256 correct/);
    await page.selectOption("#copies", "5");
    assert.match(await page.innerText("#stats"), /936 B Flash/);
    await page.selectOption("#copies", "1");
    await page.reload();
    await prediction("Banana");
    await selected("banana-web");
    assert.equal(await page.getAttribute("#pick", "data-outcome"), "positive");
    await page.locator("#sample button").last().click();
    await prediction("not Banana");
    assert.equal(await page.getAttribute("#pick", "data-outcome"), "negative");
    await task("food");
    await prediction("Curry");
    assert.equal(await page.getAttribute("#pick", "data-outcome"), null);
    await task("banana");
    await prediction("not Banana");
    for (const [key, label] of [["crack", "Crack"], ["bolt", "Hex bolt"]]) {
      await task(key);
      await page.reload();
      const crack = key === "crack";
      await selected(crack ? "crack-recall" : "bolt-axis");
      assert.equal(await page.locator("#rows button[data-model]").count(), crack ? 9 : 8);
      await prediction(label);
      assert.match(await page.innerText("#stats"), crack ? /96 B Flash/ : /97 B Flash/);
      assert.match(await page.innerText("#errors"), crack ? /Missed 25 of 3,931/ : /Missed 0 of 22/);
      assert.ok(await page.locator("#field").isVisible());
      assert.match(await page.innerText("#field-note"), crack ? /5,692 of 8,484/ : /310 screw crops/);
      if (crack) {
        await page.locator("#sample button").nth(2).click();
        await prediction("Crack");
        await page.locator("#sample button").first().click();
      }
      await page.click("#field summary");
      assert.equal(await page.innerText("#field-min-target"), "437");
      assert.equal(await page.innerText("#field-min-other"), "86");
      assert.ok(await page.isDisabled("#field-run"));
      const target = asset("assets/" + (crack ? "crack-1" : "bolt-1") + ".jpg");
      if (crack) {
        const raw = (name, size) => ({name, mimeType: "application/octet-stream", buffer: Buffer.alloc(size)});
        await page.setInputFiles("#field-target", raw("crop.rgb", 3071));
        await page.setInputFiles("#field-other", raw("blank.rgb", 3072));
        await page.click("#field-run");
        await page.getByText(/Batch stopped.*3,072/).waitFor();
        await page.setInputFiles("#field-target", raw("crop.rgb", 3072));
        await page.click("#field-run");
        await page.getByText(/Repeated crop.*blank.rgb.*crop.rgb/).waitFor();
        // A native-size PNG must reach the predictor unchanged. Browser
        // interpolation on a 32 → 480 → 32 round trip can alter this pattern.
        const pixels = await page.evaluate(() => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 32;
          const ctx = canvas.getContext("2d");
          for (let x = 0; x < 32; x++) {
            ctx.fillStyle = x % 2 ? "white" : "black";
            ctx.fillRect(x, 0, 1, 32);
          }
          return canvas.toDataURL().split(",")[1];
        });
        const stripes = Buffer.from(Array.from({length: 3072}, (_, i) => Math.floor(i / 3) % 2 * 255));
        await page.setInputFiles("#field-target", {name: "a.png", mimeType: "image/png", buffer: Buffer.from(pixels, "base64")});
        await page.setInputFiles("#field-other", {name: "b.rgb", mimeType: "application/octet-stream", buffer: stripes});
        await page.click("#field-run");
        await page.getByText(/Repeated crop.*b.rgb.*a.png/).waitFor();
      }
      await page.setInputFiles("#field-target", target);
      await page.setInputFiles("#field-other", target);
      await page.click("#field-run");
      await page.getByText(/Batch stopped.*Repeated crop/).waitFor();
      assert.ok(await page.isHidden("#field-report"));
      const other = asset("assets/" + (crack ? "plain-1" : "other-1") + ".jpg");
      await page.setInputFiles("#field-other", other);
      await page.click("#field-run");
      await page.getByText("Descriptive results only").waitFor();
      const result = JSON.parse(await download("#field-report", ".json"));
      assert.equal(result.id, crack ? "crack-recall" : "bolt-axis");
      assert.equal(result.images.length, 2);
      assert.equal(result.misses.upper, null);
      assert.equal(result.misses.errors, 0);
      assert.equal(result.falseAlarms.errors, 0);
      await page.check("#field-independent");
      assert.ok(await page.isHidden("#field-results"));
      await page.click("#field-run");
      await page.locator("#field-results").waitFor();
      assert.match(await page.innerText("#field-results"), /Inconclusive|exceeds/);
      await page.setInputFiles("#field-other", []);
      assert.equal(await page.isChecked("#field-independent"), false);
      assert.ok(await page.isHidden("#field-report"));
      await row(crack ? "crack-slant" : "bolt-tint").click();
      assert.match(await page.innerText("#stats"), crack ? /96 B Flash/ : /99 B Flash/);
      assert.match(await page.innerText("#field-note"), crack ? /6,258 of 8,484/ : /310 screw crops/);
      await row(key + "-center").click();
      assert.equal(await page.inputValue("#field-target"), "");
      assert.ok(await page.isHidden("#field-report"));
      assert.equal(await page.innerText("#format"), crack ? "V · Center" : "W · Center");
      assert.match(await page.innerText("#stats"), /92 B Flash/);
      await page.selectOption("#copies", "2");
      assert.match(await page.innerText("#stats"), /88 B \+ 2 × 4 B = 96 B Flash/);
      await page.selectOption("#copies", "1");
      await row(crack ? "crack-diagonal" : "bolt-strips").click();
      assert.ok(await page.isHidden("#field"));
      await prediction(label);
      assert.match(await page.innerText("#stats"), crack ? /122 B Flash/ : /121 B Flash/);
      assert.match(await page.innerText("#errors"), crack ? /Missed 21 of 3,931/ : /Missed 0 of 22/);
      await row(key + "-bands").click();
      assert.match(await page.innerText("#stats"), /111 B Flash/);
      await page.selectOption("#copies", "2");
      assert.match(await page.innerText("#stats"), /122 B Flash/);
      await page.selectOption("#copies", "1");
      await row(crack ? "crack-lines" : "bolt-rings").click();
      assert.match(await page.innerText("#stats"), crack ? /249 B Flash/ : /296 B Flash/);
      assert.match(await page.innerText("#errors"), crack ? /Missed 20 of 3,931/ : /Missed 0 of 22/);
      await page.selectOption("#copies", "2");
      assert.match(await page.innerText("#stats"), crack ? /260 B Flash/ : /322 B Flash/);
      await page.selectOption("#copies", "1");
      await prediction(label);
      if (crack) {
        // Retain the fine-crack miss so switching classifiers shows a real tradeoff.
        await page.locator("#sample button").nth(2).click();
        await prediction("not Crack");
        assert.match(await page.innerText("#reference"), /Fine crack/);
        await row("crack-edge").click();
        await prediction("Crack");
        await row("crack-lines").click();
      }
      await page.locator("#sample button").nth(1).click();
      await prediction("not " + label);
      await row(key + "-edge").click();
      await prediction("not " + label);
      await page.locator("#sample button").first().click();
      await prediction(label);
    }
    await task("banana");
    await page.setInputFiles("#file", asset("research/banana.png"));
    await prediction("Banana");

    await page.click("#try-stream");
    await selected("crack-stream");
    assert.equal(await page.getAttribute("#stream-qr", "href"), await page.getAttribute("#download", "href"));
    assert.equal(await page.textContent("#field-side"), "64 × 64");
    // Scan every PNG. Exercise both download buttons for a subset to stay
    // below the browser's automatic download limit.
    const downloads = new Set(["unary", "banana-web",
      "crack-slant", "bolt-tint", "crack-recall", "bolt-axis", "crack-center", "bolt-center"]);
    let bananaQR;
    for (const { id, task: category, model } of models) {
      await task(category);
      await row(id).click();
      await selected(id);
      const href = await page.getAttribute("#download", "href");
      assert.match(href, /^data:image\/png;base64,/);
      const png = Buffer.from(href.split(",")[1], "base64");
      if (downloads.has(id)) {
        assert.deepEqual(await download("#download", ".png"), png, id);
        assert.deepEqual(await download("#raw", ".bin"), Buffer.from(model, "base64"), id);
      }
      if (id === "banana-web") bananaQR = png;
      // Scan from the other task, keeping the uploaded photo in view.
      await task(category === "food" ? "banana" : "food");
      await page.setInputFiles("#read", { name: "model.png", mimeType: "image/png", buffer: png });
      await selected(id);
      assert.equal((await page.textContent("#msg")).trim(), "");
      assert.equal(await page.getAttribute("#view img", "alt"), "Your photo");
      assert.ok(await page.locator("#reference").isHidden());
      if (category === "banana") await prediction("Banana");
      assert.equal(await page.getAttribute("#raw", "href"), "data:application/octet-stream;base64," + model, id);
    }
    for (const [key, name] of [["food", "Food & drink"], ["crack", "Crack"], ["bolt", "Hex bolt"], ["banana", "Banana"]]) {
      await page.goto(url + "#" + key);
      await page.click(".use-web:visible");
      await page.waitForFunction(expected => document.querySelector("#model-open .current-name")?.textContent === expected, name);
    }
    await page.goto(base.href);
    await page.waitForFunction(() => document.querySelector("#model-open .current-name")?.textContent === "Curry");
    await page.setInputFiles("#photo-file", { name: "banana.png", mimeType: "image/png", buffer: bananaQR });
    await page.waitForFunction(() => document.querySelector("#model-open .current-name")?.textContent === "Banana");
    await page.setInputFiles("#photo-file", asset("research/banana2.png"));
    await page.waitForFunction(() => document.querySelector("#label")?.textContent === "Banana");
    assert.deepEqual(errors, []);
    console.log(engine.name(), `Embedded · offline reload, layout, Flash totals, photos, ${models.length} QR round trips and Banana in the main app OK`);
  } finally {
    await browser.close();
  }
}
