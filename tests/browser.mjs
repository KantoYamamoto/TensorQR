import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { curry, hotdog, sushi } from "../docs/samples.js";
import { dishes } from "./legacy-dishes.mjs";
import { modelURL } from "../docs/qr.js";
import { createTarget, encodeModel, encodeForIPhone, decodeModel } from "../docs/model.js";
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
  const color = selector => page.locator(selector).evaluate(node => getComputedStyle(node).color);
  const positive = await color("#label");
  assert.equal(await page.isChecked("#maybe"), false);
  assert.equal(await page.getAttribute("html", "lang"), "en");
  assert.equal(await page.locator('footer a[href^="https://x.com/"]').count(), 2);
  assert.equal(await page.locator("#creator input[type=file], #creator [role=tab]").count(), 0);
  assert.equal(await page.locator("#creator [name=weights]").count(), 1);
  assert.equal(await page.locator("#photos button").count(), 8);
  assert.equal(await page.locator("#share-open, #publish-current").count(), 0);
  assert.equal(await page.locator("dialog[open]").count(), 0);
  const readQRExample = async section => {
    await click(section + " .qr-format summary");
    const code = page.locator(section + " .qr-format pre code");
    assert.ok(await code.isVisible());
    return JSON.parse(await code.textContent());
  };
  await click("#help-open");
  const example = await readQRExample("#help");
  assert.equal("TQR2:" + Buffer.from(JSON.stringify(example)).toString("base64"),
    encodeModel({ ...hotdog, maybeThreshold: -0.11 }));
  await close();
  await click("#score-open");
  assert.match(await page.innerText("#how"), /Scores above 0.1/);
  await close();
  for (const width of [320, 375, 381, 390, 414, 768, 900, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.innerText("#create-open"), "Create QR");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      document.querySelector("#read-open").offsetHeight < 50));
  }
  await page.setViewportSize({width:390,height:844});
  await click("#toggle-pixels");
  assert.ok(await page.isVisible("#pixels"));
  await click("#toggle-pixels");
  await click("#photos [data-id='sample-07']");
  await result("not Curry");
  const negative = await color("#label");
  assert.notEqual(positive, negative);
  await click("#model-open");
  await page.locator("#options .model-row").nth(1).click();
  await click("#photos [data-id='sample-13']");
  await page.waitForFunction(() => document.querySelector("#source img").alt === "Cappuccino");
  await result("not Hot dog");
  const originalScore = await page.innerText("#score");
  await click("#maybe");
  await result("maybe Hot dog");
  const uncertain = await color("#label");
  assert.equal(new Set([positive, negative, uncertain]).size, 3);
  assert.equal(await page.innerText("#score"), originalScore);
  assert.equal(page.url(), modelURL({ ...hotdog, maybeThreshold: -0.11 },base));
  await click("#score-open");
  assert.match(await page.innerText("#score-result"), /^maybe Hot dog/);
  assert.match(await page.innerText("#how"), /above -0.11/);
  assert.equal(await color("#score-result"), uncertain);
  await close();
  await page.reload();
  await result("Hot dog");
  assert.ok(await page.isChecked("#maybe"));
  await click("#photos [data-id='sample-13']");
  await result("maybe Hot dog");
  await click("#maybe");
  await result("not Hot dog");
  assert.equal(await color("#label"), negative);

  // Share settings change the recipient's view independently of the sender's.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: text => { window.copied = text; } } });
    Object.defineProperty(navigator, "share", { value: data => { window.shared = data.url; } });
    document.querySelector("#submit-link").addEventListener("click", e => e.preventDefault());
  });
  await click("#create-open");
  await page.fill('[name="target"]', hotdog.name);
  await page.fill('[name="threshold"]', String(hotdog.threshold));
  await page.fill('[name="weights"]', hotdog.weights);
  await click("#creator [type=submit]");
  await page.waitForSelector("#sharing");
  assert.equal(await page.isChecked("#share-maybe"), false);
  await click("#share-maybe");
  await page.fill("#share-maybe-threshold", "-0.01");
  assert.ok(await page.isVisible("#share-error"));
  assert.ok(await page.isHidden("#large-qr"));
  assert.ok(await page.isDisabled("#download"));
  await page.fill("#share-maybe-threshold", "-0.2");
  const shared = { ...hotdog, maybeThreshold: -0.2 };
  const sharedLink = modelURL(shared,base);
  await click("#sharing .copy");
  await click("#share-native");
  assert.deepEqual(await page.evaluate(() => [window.copied, window.shared]), [sharedLink, sharedLink]);
  await click("#publish summary");
  await click("#submit-link");
  assert.equal(await page.getAttribute("#submit-link", "href"), submissionURL(shared));
  await click('[data-mode="raw"]');
  assert.ok(await page.isHidden("#share-maybe"));
  await click("#sharing .copy");
  assert.equal(await page.evaluate(() => window.copied), encodeForIPhone(hotdog));
  await click('[data-mode="web"]');
  assert.ok(await page.isChecked("#share-maybe"));
  const withMaybeDownload = page.waitForEvent("download");
  await click("#download");
  const withMaybePath = await (await withMaybeDownload).path();
  await close();
  await result("not Hot dog");
  assert.equal(page.url(), modelURL(hotdog,base));
  await click("#read-open");
  const readFile = (await import("node:fs")).readFileSync;
  await page.setInputFiles("#qr-file", {name:"maybe.png", mimeType:"image/png", buffer:readFile(withMaybePath)});
  await result("maybe Hot dog");
  assert.equal(page.url(), sharedLink);
  assert.deepEqual(await page.locator("#options .model-row strong").allTextContents(), ["Curry", "Hot dog", "Sushi"]);
  assert.ok(await page.isHidden("#sharing"));
  assert.ok(await page.isChecked("#maybe"));
  await click("#read-open");
  await page.setInputFiles("#qr-file", "docs/examples/hotdog.png");
  await result("not Hot dog");
  assert.equal(await page.isChecked("#maybe"), false);
  await click("#photos [data-id='sushi']");
  await click("#model-open");
  await page.locator("#options .model-row").nth(2).click();
  await result("Sushi");
  assert.equal(page.url(), modelURL(sushi,base));
  await click("#read-open");
  await click("#paste summary");
  await page.fill("#code-input", "https://example.org/ignore");
  await click("#paste-load");
  await page.waitForSelector("#scan-error");
  assert.equal(page.url(),modelURL(sushi,base));
  await close();

  for (const [key, model] of Object.entries({curry, hotdog})) {
    await click("#read-open");
    await page.setInputFiles("#qr-file", "docs/examples/" + key + ".png");
    await page.waitForSelector("#reader", {state:"hidden"});
    assert.equal(page.url(), modelURL(model, base));
  }
  await page.setInputFiles("#photo-file","docs/assets/hotdog.jpg");
  await result("Hot dog");
  await click("#live");
  await page.waitForSelector("#source video");
  await result("not Hot dog");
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
  assert.equal(await page.innerText("#creator-title"), "Create QR");
  assert.equal((await page.innerText("#creator [type=submit]")).trim(), "Create QR");
  await click("[data-example]");
  await page.fill('[name="weights"]', "[1, 2]");
  await click("#creator [type=submit]");
  assert.match(await page.innerText("#creator .error"), /450 weights/);
  await click("[data-example]");
  await page.fill('[name="target"]',"カレー検証用");
  await click('[name="includeMaybe"]');
  assert.equal(await page.inputValue('[name="maybeThreshold"]'),"0");
  await page.fill('[name="maybeThreshold"]',"0.1");
  await click("#creator [type=submit]");
  assert.match(await page.innerText("#creator .error"), /lower than/);
  await page.fill('[name="maybeThreshold"]',"-0.25");
  await click("#creator [type=submit]");
  await page.waitForSelector("#sharing");
  const custom = createTarget("カレー検証用",0.1,curry.weights,-0.25);
  assert.ok(await page.isChecked("#share-maybe"));
  assert.equal(await page.inputValue("#share-maybe-threshold"),"-0.25");
  assert.equal(page.url(), modelURL(custom,base));
  const download = page.waitForEvent("download");
  await click("#download");
  const qrFile = await (await download).path();
  await click("#share-maybe");
  await click("#sharing .copy");
  const withoutMaybe = createTarget(custom.name, custom.threshold, custom.weights);
  assert.equal(await page.evaluate(() => window.copied), modelURL(withoutMaybe,base));
  assert.equal(page.url(), modelURL(custom,base));
  await click('[data-mode="raw"]');
  assert.ok((await page.textContent("#qr-note")).includes(String(encodeForIPhone(custom).length)));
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
  await click("#photos [data-id='sample-07']");
  await result("牛丼");
  assert.ok(await page.isHidden("#maybe"));
  assert.equal(await color("#label"), await color("body"));
  await click("#photos [data-id='sample-13']");
  await result("カプチーノ");
  await click("#photos [data-id='sample-03']");
  await result("カレー");
  assert.equal(await page.innerText("#model-open .current-name"), legacy.name);
  assert.ok(await page.isHidden("#sharing"));

  // Select a gallery entry while another model is active.
  await click("#model-open");
  await click("#options .model-row:last-child");
  assert.equal(page.url(), modelURL(sushi,base));
  const mock = new URL(submissionURL(legacy)).searchParams;
  await page.evaluate(issue => {
    const realFetch = window.fetch.bind(window);
    window.fetch = (url, init) => String(url).startsWith("https://api.github.com/repos/KantoYamamoto/TensorQR/issues?")
      ? Promise.resolve(Response.json([issue])) : realFetch(url, init);
  }, {state:"open", ...Object.fromEntries(mock), user:{login:"example"},number:42});
  await click("#model-open");
  await click("#gallery-open");
  await page.waitForSelector(".gallery-item");
  assert.equal(await page.locator("#publish-current").count(), 0);
  await click(".gallery-item .model-row");
  await result("カレー");
  assert.equal(page.url(), modelURL(legacy,base));
  assert.equal(await page.locator("dialog[open]").count(), 0);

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

  // The Sushi QR link opens with its own sample photo, even offline.
  await click("#read-open");
  await page.setInputFiles("#qr-file", "docs/examples/sushi.png");
  await page.waitForSelector("#reader", {state:"hidden"});
  assert.equal(page.url(), modelURL(sushi, base));
  await page.reload();
  await result("Sushi");
  assert.equal(await page.getAttribute("#photos [aria-pressed=true]", "data-id"), "sushi");
  assert.equal(await page.isChecked("#maybe"), false);
  assert.equal(await page.getAttribute("#attribution", "href"), "credits.html#sushi");
  await click("#photos [data-id='sample-03']");
  await result("not Sushi");

  await page.goto(new URL("credits.html", base).href);
  assert.equal(await page.getAttribute("html", "lang"), "en");
  assert.equal(await page.locator(".credits a[download]").count(), 4);
  assert.equal(await page.locator("#dishes").count(), 0);
  assert.equal(await page.getAttribute("#sushi a[download]", "href"), "examples/sushi.png");
  assert.deepEqual(await readQRExample("#format"), example);
  assert.deepEqual(errors,[]);
  console.log("PASS · samples, PNG and camera imports, live inference, creation, sharing, gallery, offline reload");
} finally {
  await browser.close();
}
