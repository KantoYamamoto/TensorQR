import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { curry, dishes, hotdog } from "../docs/samples.js";
import { modelURL } from "../docs/qr.js";
import { encodeModel, decodeModel } from "../docs/model.js";
import { submissionURL } from "../docs/gallery.js";

const base = process.env.LOCAL_URL || "http://127.0.0.1:8080/";
const browser = process.env.BROWSER === "webkit" ? await webkit.launch() : await chromium.launch({channel: "chrome"});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}, locale:"ja-JP"});
  const errors = [];
  page.setDefaultTimeout(8000);
  page.on("pageerror", error => errors.push(error.message));
  // Deterministic video input. Never request access to the test machine's camera.
  await page.addInitScript(() => {
    const streams = [];
    window.checkStopped = () => streams.every(s => s.getTracks().every(t => t.readyState === "ended"));
    const getUserMedia = async options => {
      if (!options.video || options.audio) throw new Error("Expected video only");
      const image = new Image();
      image.src = window.cameraPhoto || "assets/sample-03.jpg";
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      const stream = canvas.captureStream(10);
      streams.push(stream);
      const timer = setInterval(() => {
        if (stream.getTracks()[0].readyState === "ended") return clearInterval(timer);
        ctx.drawImage(image, 0, 0);
      }, 150);
      return stream;
    };
    Object.defineProperty(navigator, "mediaDevices", {value:{getUserMedia}});
  });
  const result = label => page.waitForFunction(expected => document.querySelector("#label").textContent === expected, label);
  const close = () => page.locator("dialog[open] .close").click();
  const click = selector => page.locator(selector).click();
  await page.goto(base);
  await result("Curry");
  assert.equal(await page.getAttribute("html", "lang"), "en");
  assert.equal(await page.locator("#creator input[type=file], #creator [role=tab]").count(), 0);
  assert.equal(await page.locator("#creator [name=weights]").count(), 1);
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await click("#score-open");
  assert.match(await page.innerText("#how"), /Scores above 0.1/);
  await close();
  for (const width of [320, 375, 390, 414, 768, 900, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      document.querySelector("#read-open").offsetHeight < 50));
  }
  await page.setViewportSize({width:390,height:844});
  await click("#toggle-pixels");
  assert.ok(await page.isVisible("#pixels"));
  await click("#toggle-pixels");
  await click("#photos [data-id='sample-07']");
  await result("Not curry");
  await click("#model-open");
  await click("#options .model-row:last-child");
  await result("Beef bowl");
  assert.equal(page.url(), modelURL(dishes,base));
  await click("#read-open");
  await click("#paste summary");
  await page.fill("#code-input", "https://example.org/ignore");
  await click("#paste-load");
  await page.waitForSelector("#scan-error");
  assert.equal(page.url(),modelURL(dishes,base));
  await close();

  for (const [key, model] of Object.entries({curry, dishes, hotdog})) {
    await click("#read-open");
    await page.setInputFiles("#qr-file", "docs/examples/" + key + ".png");
    await page.waitForSelector("#reader", {state:"hidden"});
    assert.equal(page.url(), modelURL(model, base));
  }
  await page.setInputFiles("#photo-file","docs/assets/hotdog.jpg");
  await result("Hot dog");
  await click("#live");
  await page.waitForSelector("#source video");
  await result("Not a hot dog");
  await click("#model-open");
  await click("#options .model-row:first-child");
  await result("Curry");
  assert.ok(await page.isVisible("#source video"));
  await click("#live");
  assert.ok(await page.evaluate(() => window.checkStopped()));
  await page.evaluate(() => { window.cameraPhoto = "examples/curry.png"; });
  await click("#read-open");
  await click("#scan-start");
  await page.waitForSelector("#reader", {state:"hidden"});
  assert.equal(page.url(),modelURL(curry,base));
  assert.ok(await page.evaluate(() => window.checkStopped()));

  await click("#create-open");
  await click("[data-example]");
  await page.fill('[name="weights"]', "[1, 2]");
  await click("#creator [type=submit]");
  assert.match(await page.innerText("#creator .error"), /450 weights/);
  await click("[data-example]");
  await page.fill('[name="convName"]',"カレー検証用");
  await page.fill('[name="high"]',"カレーあり");
  await click("#creator [type=submit]");
  await page.waitForSelector("#sharing");
  const custom = { ...curry, labels: ["Not curry","カレーあり"], name:"カレー検証用" };
  assert.equal(page.url(), modelURL(custom,base));
  const download = page.waitForEvent("download");
  await click("#download");
  const qrFile = await (await download).path();
  await click('[data-mode="raw"]');
  assert.ok((await page.textContent("#qr-note")).includes(String(encodeModel(custom).length)));
  await close();
  await click("#model-open");
  await click("#options .model-row:last-child");
  await click("#read-open");
  const bytes = (await import("node:fs")).readFileSync(qrFile);
  await page.setInputFiles("#qr-file", {name:"saved.png", mimeType:"image/png", buffer:bytes});
  await page.waitForSelector("#reader", {state:"hidden"});
  assert.equal(page.url(),modelURL(custom,base));
  // Both formats work directly in the single weights form.
  await click("#create-open");
  await click("[data-example]");
  const values = [...curry.weights].flatMap(char => {
    const pair = char.charCodeAt(0) % 81;
    return [Math.floor(pair / 9) / 8 - 0.5, (pair % 9) / 8 - 0.5];
  });
  await page.fill('[name="weights"]', JSON.stringify(values));
  await click("#creator [type=submit]");
  await page.waitForSelector("#sharing");
  assert.deepEqual(decodeModel(new URL(page.url()).hash.slice(1)), curry);
  await close();

  // A previously shared color model can still be opened without recreating it.
  const legacy = { ...dishes, name:"料理と飲み物", labels:["カレー","牛丼","カプチーノ","ラーメン"] };
  await click("#read-open");
  await click("#paste summary");
  await page.fill("#code-input", encodeModel(legacy));
  await click("#paste-load");
  await page.waitForSelector("#reader", {state:"hidden"});
  await click("#photos [data-id='sample-13']");
  await result("カプチーノ");
  await click("#photos [data-id='sample-03']");
  await result("カレー");
  await click("#share-open");
  assert.equal(await page.innerText("#sharing .current-name"), legacy.name);
  await close();

  // No external submissions. Intercept the list API and the new issue draft.
  const mock = new URL(submissionURL(legacy)).searchParams;
  await page.evaluate(issue => {
    const realFetch = window.fetch.bind(window);
    window.fetch = (url, init) => String(url).startsWith("https://api.github.com/repos/KantoYamamoto/TensorQR/issues?")
      ? Promise.resolve(Response.json([issue])) : realFetch(url, init);
    // Allow the app to set its draft href, without navigating to GitHub.
    document.querySelector("#submit-link").addEventListener("click", e => e.preventDefault());
  }, {state:"open", ...Object.fromEntries(mock), user:{login:"example"},number:42});
  await click("#model-open");
  await click("#gallery-open");
  await page.waitForSelector(".gallery-item");
  await click("#publish-current");
  await click("#submit-link");
  assert.equal(await page.getAttribute("#submit-link", "href"), submissionURL(legacy));
  await close();

  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.context().setOffline(true);
  await page.reload();
  await result("カレー");
  await click("#photos [data-id='sample-13']");
  await result("カプチーノ");
  await click("#model-open");
  await click("#manage");
  assert.equal(await page.locator(".saved-item").count(),2);
  await click(".saved-item:first-child .model-row");
  await page.goto(new URL("credits.html", base).href);
  assert.equal(await page.getAttribute("html", "lang"), "en");
  assert.equal(await page.locator(".credits a[download]").count(),3);
  assert.deepEqual(errors,[]);
  console.log("PASS · samples, PNG and camera imports, live inference, creation, sharing, gallery, offline reload");
} finally {
  await browser.close();
}
