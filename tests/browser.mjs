import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { curry, hotdog, sushi, cat, mug, food, crack, bolt } from "../docs/presets.js";
import { modelURL, qrVersion } from "../docs/qr.js";
import {
  createTarget, createFour, defaultMaybeThreshold, encodeModel, modelFromText, modelHash, modelSize
} from "../docs/compact.js";
import { submissionURL } from "../docs/gallery.js";

const base = process.env.LOCAL_URL || "http://127.0.0.1:8080/";
// Keep existing links to sample photos working, including shared model hashes.
const samplesPage = new URL("demo.html", base).href;
const samplesURL = model => samplesPage + modelHash(model);
const samples = { curry, hotdog, sushi, cat, mug, food, crack, bolt };
const hotdogMaybe = { ...hotdog, maybeThreshold: 6.875 };
const emoji = { curry: "🍛", hotdog: "🌭", sushi: "🍣", cat: "🐱", mug: "☕", food: "🍽️", crack: "🧱", bolt: "🔩" };
const photoCounts = { samples: 16, stream: 26 };
const browser = process.env.BROWSER === "webkit" ? await webkit.launch() : await chromium.launch({channel: "chrome"});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}, locale:"ja-JP"});
  const errors = [];
  page.setDefaultTimeout(8000);
  page.on("pageerror", error => errors.push(error.message));
  // Record attempts across navigations, even if the app handles the rejection.
  await page.exposeFunction("cameraRequested", () => errors.push("Unexpected camera access while browsing samples"));
  await page.addInitScript(() => {
    const getUserMedia = async () => {
      await window.cameraRequested();
      throw new Error("No camera for sample photos");
    };
    Object.defineProperty(navigator, "mediaDevices", {value:{getUserMedia}});
  });
  const result = label => page.waitForFunction(expected => document.querySelector("#label").textContent === expected, label);
  // Base44 codes can contain *, which Playwright interprets in URL globs.
  const waitForModel = model => page.waitForURL(url => url.href === samplesURL(model));
  const close = () => page.locator("dialog[open] .close").click();
  const click = selector => page.locator(selector).click();
  const selectModel = async model => {
    await click("#model-open");
    await page.locator("#options").getByText(model.name, {exact:true}).click();
    await waitForModel(model);
  };
  const chooseMore = async selector => {
    await click("#more-open");
    await click(selector);
  };
  const openQR = async (file, model) => {
    const photo = await page.getAttribute("#source img", "src");
    await page.setInputFiles("#photo-file", file);
    await waitForModel(model);
    assert.equal(await page.getAttribute("#source img", "src"), photo);
  };
  await page.goto(samplesPage);
  await result("Curry");
  const color = selector => page.locator(selector).evaluate(node => getComputedStyle(node).color);
  const positive = await color("#label");
  assert.equal(await page.isChecked("#maybe"), false);
  assert.equal(await page.getAttribute("html", "lang"), "en");
  assert.doesNotMatch(await page.innerText("footer"), /inspired by/i);
  assert.equal(await page.locator("#creator input[type=file], #creator [role=tab]").count(), 0);
  assert.equal(await page.locator("#creator [name=weights]").count(), 1);
  assert.equal(await page.locator("#photos button").count(), photoCounts.samples);
  assert.match(await page.title(), /Sample photos/);
  assert.equal(await page.innerText("#image-type"), "Sample");
  assert.equal(await page.innerText("header #playground-link"), "Playground");
  assert.equal(await page.innerText("header #embedded-link"), "Embedded");
  assert.equal(await page.getAttribute("header #embedded-link", "href"), "embedded.html");
  assert.equal(await page.innerText(".controls #pick"), "Open photo");
  assert.equal(await page.innerText(".controls #input-link"), "Camera");
  assert.equal(await page.locator("#toggle-pixels, #qr-file, #scan-start").count(), 0);
  assert.ok(await page.isHidden("#create-open"));
  assert.ok(await page.isHidden("#read-open"));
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
  assert.deepEqual(createTarget(example.target, example.threshold, example.weights, example.maybeThreshold), hotdogMaybe);
  await click("#help [data-format=four]");
  const fourExample = JSON.parse(await page.textContent("#help .qr-format pre code"));
  assert.deepEqual(createFour("", fourExample.labels, fourExample.weights), food);
  assert.equal(await page.textContent("#help .qr-format .prefix"), "TQV:");
  await close();
  await click("#score-open");
  assert.ok((await page.innerText("#how")).includes(String(curry.threshold)));
  await close();
  for (const width of [320, 375, 381, 390, 414, 768, 900, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    const playground = await page.locator("#playground-link").boundingBox();
    const embedded = await page.locator("#embedded-link").boundingBox();
    assert.ok(playground && embedded && playground.y === embedded.y);
    assert.ok(playground.x + playground.width < embedded.x);
    assert.ok(await page.isVisible("#more-open"));
    assert.ok(await page.isVisible(".prediction #pixels"));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.setViewportSize({width:390,height:844});
  const thumbnail = page.locator(".prediction #pixels");
  assert.deepEqual(await thumbnail.evaluate(c => [c.width, c.height]), [32, 32]);
  const curryPixels = await thumbnail.evaluate(c => c.toDataURL());
  await click("#photos [data-id='sample-07']");
  await result("not Curry");
  assert.notEqual(await thumbnail.evaluate(c => c.toDataURL()), curryPixels);
  const negative = await color("#label");
  assert.notEqual(positive, negative);
  await selectModel(hotdog);
  await click("#photos [data-id='sample-13']");
  await page.waitForFunction(() => document.querySelector("#source img").alt === "Cappuccino");
  await result("not Hot dog");
  const originalScore = await page.innerText("#score");
  await click("#maybe");
  assert.equal(page.url(), samplesURL({ ...hotdog, maybeThreshold: defaultMaybeThreshold(hotdog.threshold) }));
  // The Playground QR sets a wider band for the cappuccino sample.
  await openQR("docs/examples/hotdog-maybe.png", hotdogMaybe);
  await result("maybe Hot dog");
  const uncertain = await color("#label");
  assert.equal(new Set([positive, negative, uncertain]).size, 3);
  assert.equal(await page.innerText("#score"), originalScore);
  assert.equal(page.url(), samplesURL(hotdogMaybe));
  assert.equal(await page.locator("#input-link").evaluate(link => link.href), modelURL(hotdogMaybe, base));
  await click("#score-open");
  assert.match(await page.innerText("#score-result"), /^maybe Hot dog/);
  assert.ok((await page.innerText("#how")).includes(String(hotdogMaybe.maybeThreshold)));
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
  await chooseMore("#create-open");
  await page.fill('[name="target"]', hotdog.name);
  await page.fill('[name="threshold"]', String(hotdog.threshold));
  await page.fill('[name="weights"]', hotdog.weights);
  await click("#creator [type=submit]");
  await page.waitForSelector("#sharing");
  assert.equal(await page.isChecked("#share-maybe"), false);
  await click("#share-maybe");
  assert.equal(await page.inputValue("#share-maybe-threshold"), String(defaultMaybeThreshold(hotdog.threshold)));
  await page.fill("#share-maybe-threshold", String(hotdog.threshold));
  assert.ok(await page.isVisible("#share-error"));
  assert.ok(await page.isHidden("#large-qr"));
  assert.ok(await page.isDisabled("#download"));
  await page.fill("#share-maybe-threshold", String(hotdog.threshold - 4));
  assert.ok(await page.isDisabled("#download"));
  await page.fill("#share-maybe-threshold", String(hotdogMaybe.maybeThreshold));
  assert.equal(await page.getAttribute('[data-mode="data"]', 'aria-pressed'), "true");
  await click('[data-mode="web"]');
  const sharedLink = modelURL(hotdogMaybe, base);
  await click("#sharing .copy");
  await click("#share-native");
  assert.deepEqual(await page.evaluate(() => [window.copied, window.shared]), [sharedLink, sharedLink]);
  await click("#publish summary");
  await click("#submit-link");
  assert.equal(await page.getAttribute("#submit-link", "href"), submissionURL(hotdogMaybe));
  assert.equal(await page.locator("#qr-choice button").count(), 2);
  await click('[data-mode="data"]');
  assert.ok(await page.isChecked("#share-maybe"));
  await click("#sharing .copy");
  assert.equal(await page.evaluate(() => window.copied), encodeModel(hotdogMaybe));
  await click('[data-mode="web"]');
  assert.ok(await page.isChecked("#share-maybe"));
  const withMaybeDownload = page.waitForEvent("download");
  await click("#download");
  const withMaybePath = await (await withMaybeDownload).path();
  await close();
  await result("not Hot dog");
  assert.equal(page.url(), samplesURL(hotdog));
  await openQR({name:"maybe.png", mimeType:"image/png", buffer:readFileSync(withMaybePath)}, hotdogMaybe);
  await result("maybe Hot dog");
  const options = await page.locator("#options .model-row strong").allTextContents();
  assert.deepEqual(options, Object.values(samples).map(model => model.name));
  assert.deepEqual(await page.locator("#options span.model-art").allTextContents(), Object.values(emoji));
  assert.ok(await page.isHidden("#sharing"));
  assert.ok(await page.isChecked("#maybe"));
  await openQR("docs/examples/hotdog.png", hotdog);
  await result("not Hot dog");
  assert.equal(await page.isChecked("#maybe"), false);
  await click("#photos [data-id='sushi']");
  await selectModel(sushi);
  await result("Sushi");
  await chooseMore("#read-open");
  await page.fill("#code-input", "https://example.org/ignore");
  await click("#paste-load");
  await page.waitForSelector("#scan-error");
  assert.equal(page.url(), samplesURL(sushi));
  await close();

  // Four classes use the label order supplied in Create QR.
  await chooseMore("#create-open");
  await click("#creator [data-kind=linear4]");
  assert.ok(await page.isHidden("[name=includeMaybe]"));
  assert.ok(await page.isHidden("[name=threshold]"));
  await click("#creator [data-example]");
  const labels = page.locator("#creator [name=label]");
  assert.equal(await page.inputValue("[name=modelName]"), "");
  assert.equal(await page.innerText("#creator [data-size]"), "V5-M · 79/80 bytes");
  assert.deepEqual(await labels.evaluateAll(inputs => inputs.map(input => input.value)), food.labels);
  await labels.nth(1).fill(food.labels[0]);
  await click("#creator [type=submit]");
  assert.match(await page.innerText("#creator .error"), /different labels/);
  await labels.nth(1).fill(food.labels[1]);
  await page.fill("[name=weights]", "[1, 2]");
  await click("#creator [type=submit]");
  assert.match(await page.innerText("#creator .error"), /Base64/);
  await click("#creator [data-example]");
  await page.fill("[name=modelName]", "Example model");
  await click("#creator [type=submit]");
  assert.match(await page.innerText("#creator .error"), /80 bytes/);
  await page.fill("[name=modelName]", "");
  await click("#creator [type=submit]");
  await page.waitForSelector("#sharing");
  const foodLink = modelURL(food, base);
  assert.equal(page.url(), samplesURL(food));
  assert.ok(foodLink.includes("#TQV:"));
  assert.match(await page.innerText("#qr-note"), /V5-M · 79 B model/);
  assert.equal(await page.innerText("#share-labels"), food.labels.join(" / "));
  assert.ok(await page.isHidden("#share-maybe"));
  assert.ok(await page.isVisible('#qr-choice [data-mode="data"]'));
  assert.equal(await page.locator('#qr-choice [data-mode="raw"]').count(), 0);
  await click('[data-mode="web"]');
  await click("#sharing .copy");
  await click("#share-native");
  assert.deepEqual(await page.evaluate(() => [window.copied, window.shared]), [foodLink, foodLink]);
  await click("#publish summary");
  await click("#submit-link");
  assert.equal(await page.getAttribute("#submit-link", "href"), submissionURL(food));
  const foodDownload = page.waitForEvent("download");
  await click("#download");
  const foodPath = await (await foodDownload).path();
  await close();
  await selectModel(curry);
  await openQR({name:"food.png", mimeType:"image/png", buffer:readFileSync(foodPath)}, food);
  assert.ok(await page.isHidden("#maybe"));
  assert.equal(await page.innerText("#prediction-title"), "Best of 4");
  await click("#score-open");
  assert.deepEqual(await page.locator("#class-scores > div dt").allTextContents(), food.labels);
  const scores = (await page.locator("#class-scores > div dd").allTextContents()).map(Number);
  assert.equal(scores.length, 4);
  assert.ok(scores.every(Number.isFinite));
  assert.equal(scores[3], 0);
  const winner = await page.innerText("#class-scores .winner dt");
  assert.equal(winner, await page.innerText("#label"));
  assert.equal(scores[food.labels.indexOf(winner)], Math.max(...scores));
  await close();
  for (const [id, name] of [["03", "Curry"], ["04", "Curry"], ["05c", "Curry"],
    ["07", "Beef bowl"], ["13", "Cappuccino"], ["10", "Ramen"]]) {
    await click("#photos [data-id='sample-" + id + "']");
    await page.waitForSelector("#photos [data-id='sample-" + id + "'][aria-pressed=true]");
    await result(name);
  }
  await chooseMore("#create-open");
  assert.equal(await page.getAttribute("#creator [data-kind=linear4]", "aria-pressed"), "true");
  assert.equal(await page.inputValue("[name=weights]"), food.weights);
  await click("#creator [data-close]");

  for (const [key, model] of Object.entries({curry, hotdog})) {
    await openQR("docs/examples/" + key + ".png", model);
    assert.equal(await page.textContent("#model-open .model-art"), emoji[key]);
  }
  await page.setInputFiles("#photo-file","docs/assets/hotdog.jpg");
  await page.waitForSelector("#source img[src^='blob:']");
  await result("Hot dog");
  assert.equal(await page.innerText("#image-type"), "Photo");

  await chooseMore("#create-open");
  assert.equal(await page.innerText("#creator-title"), "Create QR");
  assert.equal((await page.innerText("#creator [type=submit]")).trim(), "Create QR");
  await click("[data-example]");
  await page.fill('[name="weights"]', "[1, 2]");
  await click("#creator [type=submit]");
  assert.match(await page.innerText("#creator .error"), /Base64/);
  await click("[data-example]");
  await page.fill('[name="target"]',"カレー検証用");
  await click('[name="includeMaybe"]');
  assert.equal(await page.inputValue('[name="maybeThreshold"]'), String(defaultMaybeThreshold(curry.threshold)));
  await page.fill('[name="threshold"]', "0.1");
  await page.fill('[name="maybeThreshold"]', "0.1");
  await click("#creator [type=submit]");
  assert.match(await page.innerText("#creator .error"), /below the main threshold/);
  await page.fill('[name="maybeThreshold"]',"-0.25");
  await click("#creator [type=submit]");
  await page.waitForSelector("#sharing");
  const custom = createTarget("カレー検証用",0.1,curry.weights,-0.25);
  assert.equal(custom.threshold, 6 / 64);
  assert.ok(await page.isChecked("#share-maybe"));
  assert.equal(await page.inputValue("#share-maybe-threshold"),"-0.25");
  assert.equal(page.url(), samplesURL(custom));
  const download = page.waitForEvent("download");
  await click("#download");
  const qrFile = await (await download).path();
  await click('[data-mode="web"]');
  await click("#share-maybe");
  await click("#sharing .copy");
  const withoutMaybe = createTarget(custom.name, custom.threshold, custom.weights);
  assert.equal(await page.evaluate(() => window.copied), modelURL(withoutMaybe,base));
  assert.equal(page.url(), samplesURL(custom));
  await click('[data-mode="data"]');
  await click("#sharing .copy");
  assert.equal(await page.evaluate(() => window.copied), encodeModel(withoutMaybe));
  await close();
  await selectModel(food);
  await openQR({name:"saved.png", mimeType:"image/png", buffer:readFileSync(qrFile)}, custom);
  // Switching types preserves each weights draft and keeps the fields separate.
  await chooseMore("#create-open");
  await click("[data-example]");
  await click("#creator [data-kind=linear4]");
  assert.equal(await page.inputValue("[name=weights]"), "");
  await click("[data-example]");
  await click("#creator [data-kind=linear]");
  assert.equal(await page.inputValue("[name=weights]"), curry.weights);
  await click("#creator [type=submit]");
  await page.waitForSelector("#sharing");
  assert.deepEqual(modelFromText(page.url()), curry);
  await close();

  // Short labels leave space for an explicit name, including in gallery posts.
  const meals = createFour("Meals", ["Curry", "Beef", "Coffee", "Soup"], food.weights);
  await chooseMore("#read-open");
  await page.fill("#code-input", encodeModel(meals));
  await click("#paste-load");
  await page.waitForSelector("#reader", {state:"hidden"});
  await click("#photos [data-id='sample-07']");
  await result("Beef");
  assert.ok(await page.isHidden("#maybe"));
  assert.equal(await color("#label"), await color("body"));
  await click("#photos [data-id='sample-13']");
  await result("Coffee");
  await click("#photos [data-id='sample-03']");
  await result("Curry");
  assert.equal(await page.innerText("#model-open .current-name"), meals.name);
  assert.ok(await page.isHidden("#sharing"));

  // Select a gallery entry while another model is active.
  await selectModel(food);
  const mock = new URL(submissionURL(meals)).searchParams;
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
  await result("Curry");
  assert.equal(page.url(), samplesURL(meals));
  assert.equal(await page.locator("dialog[open]").count(), 0);

  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.context().setOffline(true);
  await page.reload();
  await result("Curry");
  await click("#photos [data-id='sample-13']");
  await result("Coffee");
  await click("#model-open");
  await click("#manage");
  assert.equal(await page.locator(".saved-item").count(), 2);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("TensorQR.saved.v2"))),
    [encodeModel(meals), encodeModel(custom)]);
  await click(".saved-item:first-child .model-row");

  // Reopening a sample QR offline selects its own positive example.
  for (const [id, example, other] of [
    ["sushi", "sushi"], ["cat", "cat"], ["mug", "mug"],
    ["crack", "crack-1", "plain-1"], ["bolt", "bolt-1", "other-1"]
  ]) {
    const model = samples[id];
    await openQR("docs/examples/" + id + ".png", model);
    await page.reload();
    await result(model.name);
    assert.equal(await page.textContent("#model-open .model-art"), emoji[id]);
    assert.equal(await page.getAttribute("#photos [aria-pressed=true]", "data-id"), example);
    assert.equal(await page.innerText("#prediction-title"), "Prediction");
    assert.ok(await page.isVisible("#maybe"));
    assert.equal(await page.isChecked("#maybe"), false);
    assert.equal(await page.getAttribute("#attribution", "href"), "playground.html#" + id);
    if (other) {
      assert.ok(await page.isVisible("#model-hint"));
      assert.equal(await color("#label"), positive);
      await click("#maybe");
      assert.equal(modelFromText(page.url()).maybeThreshold, defaultMaybeThreshold(model.threshold));
      await click("#maybe");
      await click('#photos [data-id="' + other + '"]');
      await result("not " + model.name);
      assert.equal(await color("#label"), negative);
    }
  }
  await click("#photos [data-id='sample-03']");
  await page.waitForSelector("#photos [data-id='sample-03'][aria-pressed=true]");
  await selectModel(sushi);
  assert.ok(await page.isHidden("#model-hint"));
  await result("not Sushi");
  await openQR("docs/examples/food.png", food);
  assert.equal(await page.textContent("#model-open .model-art"), emoji.food);
  assert.equal(await page.getAttribute("#attribution", "href"), "playground.html#food");

  await click("header #playground-link");
  await page.waitForURL(new URL("playground.html", base).href);
  assert.equal(await page.title(), "TensorQR Playground");
  assert.equal(await page.innerText("h1"), "Playground");
  assert.equal(await page.locator('#curry details a[href="https://x.com/mattn_jp/status/2138089947425091821"]').count(), 1);
  assert.equal(await page.locator('#hotdog details a[href="https://x.com/divamgupta/status/2137780964273316250"]').count(), 1);
  assert.deepEqual(await page.locator("header nav a").allInnerTexts(), ["Research", "Embedded", "Camera"]);
  assert.equal(await page.getAttribute("header nav a:first-child","href"),"research.html");
  assert.equal(await page.getAttribute("html", "lang"), "en");
  const home = await page.locator(".open-app img").evaluate(async img => {
    await img.decode();
    const { scanQR } = await import("./media.js");
    return scanQR(img);
  });
  assert.equal(home, "https://kantoyamamoto.github.io/TensorQR/");
  // Each sample includes a QR, and Hot dog also offers a version with Maybe.
  assert.equal(await page.locator(".sample a[download]").count(), Object.keys(samples).length + 1);
  assert.equal(await page.locator("#dishes").count(), 0);
  assert.equal(await page.locator(".sample img").count(), Object.keys(samples).length);
  const stream = page.locator("#photo-stream");
  assert.ok(await stream.isHidden());
  await page.setViewportSize({width:1280, height:1100});
  await stream.waitFor({state:"visible"});
  assert.doesNotMatch(await page.innerText("main"), /photo stream/i);
  const pane = stream.locator(".stream-window");
  assert.ok(await pane.evaluate(el => el.clientHeight > 700), "Photos should fill tall screens");
  const toggle = page.locator("#stream-toggle");
  assert.equal((await toggle.innerText()).trim(), "Pause");
  await toggle.click();
  assert.equal((await toggle.innerText()).trim(), "Play");
  const photos = await page.locator("#stream-frame img").evaluateAll(list => Promise.all(list.map(async img => {
    await img.decode();
    return img.src;
  })));
  const columns = selector => page.locator(selector).evaluateAll(images =>
    new Set(images.map(img => img.getBoundingClientRect().left)).size);
  for (const width of [390, 999, 1000, 1180, 1280]) {
    await page.setViewportSize({width, height:840});
    await stream.waitFor({state: width < 1000 ? "hidden" : "visible"});
    assert.equal(await columns(".sample-code img"), 1, "One QR column at " + width);
    if (width < 1000) continue;
    assert.equal(await columns("#stream-frame img"), 2, "Two photo columns at " + width);
    const sizes = await page.locator(".sample-code img, #stream-frame img").evaluateAll(images =>
      images.map(img => [img.clientWidth, img.clientHeight]));
    const size = sizes[0][0];
    assert.ok(size > 0 && sizes.flat().every(side => side === size), "Each photo must match the QR size at " + width);
  }
  const firstLoop = photos.slice(0, photoCounts.stream);
  assert.equal(new Set(firstLoop).size, photoCounts.stream);
  assert.deepEqual(photos.slice(photoCounts.stream), firstLoop);
  assert.equal(await page.locator("#photo-credits .sources a").count(), photoCounts.stream);
  const scrollTop = () => pane.evaluate(el => el.scrollTop);
  const top = await scrollTop();
  await click("#stream-next");
  await page.waitForFunction(y => document.querySelector(".stream-window").scrollTop > y + 1, top);
  await click("#stream-prev");
  await page.waitForFunction(y => Math.abs(document.querySelector(".stream-window").scrollTop - y) < 1, top);
  assert.equal((await toggle.innerText()).trim(), "Play");
  const viewer = page.locator("dialog#viewer");
  const checkImage = async src => {
    const image = viewer.locator("img");
    await image.waitFor();
    assert.equal(await image.evaluate(async img => { await img.decode(); return img.src; }), src);
  };
  await page.locator("#stream-frame button").first().click();
  await checkImage(firstLoop[0]);
  await click("#viewer-next");
  await checkImage(firstLoop[1]);
  await click("#viewer-prev");
  await checkImage(firstLoop[0]);
  await click("#viewer-close");
  await viewer.waitFor({state:"hidden"});

  await toggle.click();
  await pane.hover();
  const pageTop = await page.evaluate(() => scrollY);
  const start = await scrollTop();
  await page.mouse.wheel(0, 160);
  await toggle.filter({hasText: "Play"}).waitFor();
  const down = await scrollTop();
  assert.ok(down > start + 50, "The wheel should scroll the photos");
  await page.mouse.wheel(0, -80);
  await page.waitForFunction(y => document.querySelector(".stream-window").scrollTop < y, down);
  assert.equal(await page.evaluate(() => scrollY), pageTop);
  const paused = await scrollTop();
  await toggle.click();
  assert.equal(await toggle.innerText(), "Pause");
  await page.waitForFunction(y => document.querySelector(".stream-window").scrollTop > y + 2, paused);

  await page.setViewportSize({width:390, height:844});
  await stream.waitFor({state:"hidden"});
  const codes = await page.locator(".sample-code img").evaluateAll(images => images.map(img => img.src));
  for (const [id, model] of Object.entries(samples)) {
    const section = page.locator("section#" + id);
    assert.equal(await section.locator("h2 .model-art").textContent(), emoji[id]);
    const version = qrVersion(encodeModel(model));
    const spec = await section.locator("[data-model-spec]").textContent();
    assert.ok(spec.startsWith(modelSize(model) + " bytes · V" + version + "-M"));
    if (model.threshold !== undefined) assert.ok(spec.includes("above " + model.threshold + " "));
    if (id === "crack" || id === "bolt") {
      assert.ok(await section.locator('a[href="embedded.html#' + id + '"]').count());
    }
    const src = new URL("examples/" + id + ".png", base).href;
    const tryModel = section.locator(".try-model");
    assert.equal((await tryModel.innerText()).trim(), "Try model");
    assert.equal(await tryModel.evaluate(a => a.href), samplesURL(model));
    const downloads = await section.locator("a[download]").evaluateAll(links => links.map(a => a.href));
    assert.ok(downloads.includes(src));
    const data = await section.locator(".sample-code img").evaluate(async img => {
      await img.decode();
      const { scanQR } = await import("./media.js");
      return scanQR(img);
    });
    assert.equal(data, encodeModel(model));
    assert.match(data, /^TQV:/);
    assert.ok(data.length <= 122 && modelSize(model) <= 80);
    await section.locator(".sample-code").click();
    await checkImage(src);
    assert.equal(await viewer.locator("h2").innerText(), model.name);
    const width = await viewer.locator("img").evaluate(img => img.clientWidth);
    assert.equal(width % (17 + 4 * version + 8), 0, "Whole QR modules for " + model.name);
    const index = codes.indexOf(src);
    await page.keyboard.press("ArrowLeft");
    await checkImage(codes.at(index - 1));
    await page.keyboard.press("ArrowRight");
    await checkImage(src);
    await page.keyboard.press("Escape");
    await viewer.waitFor({state:"hidden"});
  }
  assert.deepEqual(await readQRExample("#format"), example);
  await click("#format [data-format=four]");
  assert.deepEqual(JSON.parse(await page.textContent("#format .qr-format pre code")), fourExample);

  // Trying a model from Playground should work offline without a camera.
  await click("#cat .try-model");
  await waitForModel(cat);
  await result("Cat");
  assert.equal(await page.getAttribute("#photos [aria-pressed=true]", "data-id"), "cat");

  await page.context().setOffline(false);
  await page.goto(new URL("credits.html?from=demo#food", base).href, {waitUntil:"commit"});
  await page.waitForURL(new URL("playground.html?from=demo#food", base).href);
  assert.equal(await page.innerText("h1"), "Playground");
  await page.waitForSelector("#food details[open]");
  await page.goto(new URL("playground.html?from=demo#curry", base).href);
  await page.waitForSelector("#curry details[open]");
  assert.deepEqual(errors,[]);
  console.log("PASS · camera-free sample photos, live thumbnail, photos and QR files, creation, sharing, gallery, offline Playground");
} finally {
  await browser.close();
}
