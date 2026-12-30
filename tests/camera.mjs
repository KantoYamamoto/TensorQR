// Simulate a rear camera without requesting access to the host camera.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { modelURL } from "../docs/qr.js";
import { curry, hotdog, sushi, food, crack, bolt } from "../docs/presets.js";

const base = process.env.LOCAL_URL || "http://127.0.0.1:8080/";
const browser = process.env.BROWSER === "webkit" ? await webkit.launch() : await chromium.launch({channel:"chrome"});
try {
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(9000);
  await page.addInitScript(() => {
    window.cameraRequests = 0;
    window.streams = [];
    window.mode = "live";
    window.stopped = () => window.streams.every(stream => stream.getTracks().every(track => track.readyState === "ended"));
    async function getUserMedia(options) {
      window.cameraRequests++;
      if (!options.video || options.audio) throw new Error("Expected video only");
      if (window.mode === "denied") throw new DOMException("Permission denied", "NotAllowedError");
      if (window.mode === "pending") await new Promise(resolve => { window.allowCamera = resolve; });
      const canvas = document.createElement("canvas");
      canvas.width = 960;
      canvas.height = 720;
      const context = canvas.getContext("2d");
      let image;
      window.pointAt = async src => {
        const next = new Image();
        next.src = src;
        await next.decode();
        image = next;
      };
      await window.pointAt("assets/sample-03.jpg");
      const stream = canvas.captureStream(10);
      window.streams.push(stream);
      const timer = setInterval(() => {
        if (stream.getVideoTracks()[0].readyState === "ended") return clearInterval(timer);
        const side = Math.min(image.width, image.height);
        context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 120, 0, 720, 720);
      }, 100);
      return stream;
    }
    Object.defineProperty(navigator, "mediaDevices", {value:{getUserMedia}});
  });
  const waitForURL = expected => page.waitForURL(url => url.href === expected);
  const click = selector => page.locator(selector).click();
  const pointAt = src => page.evaluate(src => window.pointAt(src), src);
  const result = label => page.waitForFunction(expected => document.querySelector("#label")?.textContent === expected, label);
  const thumbnail = () => page.locator("#pixels").evaluate(canvas => canvas.toDataURL());
  async function assertCameraCleared() {
    assert.ok(await page.evaluate(() => window.stopped()));
    assert.equal(await page.locator("#source > *").count(), 0);
    assert.equal(await page.innerText("#camera-status"), "Camera off");
    assert.equal(await page.innerText("#label"), "—");
    assert.equal(await page.innerText("#score"), "—");
    assert.ok(await page.isDisabled("#score-open"));
    assert.ok(await page.locator("#pixels").evaluate(canvas =>
      canvas.getContext("2d").getImageData(0, 0, 32, 32).data.every(byte => byte === 0)));
  }
  async function assertCameraNotRequested() {
    await assertCameraCleared();
    assert.equal(await page.innerText("#live"), "Start camera");
    assert.equal(await page.evaluate(() => window.cameraRequests), 0);
  }

  await page.goto(base);
  await assertCameraNotRequested();
  assert.equal(await page.innerText("header #playground-link"), "Playground");
  assert.equal(await page.innerText(".controls #pick"), "Open photo");
  assert.equal(await page.innerText(".controls #input-link"), "Sample photos");
  await click("header #playground-link");
  await waitForURL(new URL("playground.html", base).href);
  assert.equal(await page.evaluate(() => window.cameraRequests), 0);
  await page.locator("header nav").getByRole("link", {name:"Camera", exact:true}).click();
  await waitForURL(base);
  await assertCameraNotRequested();
  await page.setInputFiles("#photo-file", "docs/assets/sample-07.jpg");
  await result("not Curry");
  assert.equal(await page.evaluate(() => window.cameraRequests), 0);
  await click("#live");
  await result("Curry");
  assert.equal(await page.evaluate(() => window.cameraRequests), 1);
  assert.equal(await page.locator("#photos, #scan-start, #toggle-pixels").count(), 0);
  assert.ok(await page.isVisible(".prediction #pixels"));
  assert.ok(await page.isVisible("#source video"));
  assert.equal(await page.innerText("#live"), "Stop camera");
  const first = await thumbnail();
  await pointAt("assets/sample-07.jpg");
  await result("not Curry");
  assert.notEqual(await thumbnail(), first);

  // The same stream reads a real QR, then continues classifying.
  await pointAt("examples/hotdog-maybe.png");
  await waitForURL(modelURL({...hotdog, maybeThreshold:6.875}, base));
  assert.ok(await page.isChecked("#maybe"));
  await click("#maybe");
  await page.waitForTimeout(1200); // Keep the QR in frame for two more scans.
  assert.equal(page.url(), modelURL(hotdog, base));
  await pointAt("assets/hotdog.jpg");
  await result("Hot dog");
  for (const [id, model] of [["crack", crack], ["bolt", bolt]]) {
    await pointAt("examples/" + id + ".png");
    await waitForURL(modelURL(model, base));
    await pointAt("assets/" + id + "-1.jpg");
    await result(model.name);
  }
  await pointAt("examples/food.png");
  await waitForURL(modelURL(food, base));
  await pointAt("assets/sample-10.jpg");
  await result("Ramen");
  assert.equal(await page.evaluate(() => window.streams.length), 1);
  assert.equal(await page.evaluate(() => window.stopped()), false);
  await click("#model-open");
  await click("#options .model-row:first-child");
  await result("not Curry");
  await click("#live");
  await assertCameraCleared();

  await click("#live");
  await result("Curry");
  await page.setInputFiles("#photo-file", "docs/examples/sushi.png");
  await waitForURL(modelURL(sushi, base));
  await result("not Sushi");
  assert.ok(await page.isVisible("#source video"));
  await page.setInputFiles("#photo-file", "docs/assets/sushi.jpg");
  await result("Sushi");
  assert.ok(await page.evaluate(() => window.stopped()));
  assert.equal(await page.innerText("#live"), "Start camera");
  // Opening a photo replaces the camera frame and shows its own model input.
  assert.ok(await page.evaluate(async () => {
    const { pixels } = await import("./media.js");
    const rgb = pixels(document.querySelector("#source img"));
    const rgba = document.querySelector("#pixels").getContext("2d").getImageData(0, 0, 32, 32).data;
    return rgb.every((value, i) => rgba[i + Math.floor(i/3)] === value);
  }));

  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.context().setOffline(true);
  await click(".controls #input-link");
  await waitForURL(new URL("demo.html" + new URL(modelURL(sushi, base)).hash, base).href);
  await result("Sushi");
  assert.equal(await page.evaluate(() => window.cameraRequests), 0);
  await click(".controls #input-link");
  await waitForURL(modelURL(sushi, base));
  await assertCameraNotRequested();
  assert.equal(await page.innerText("#model-open .current-name"), "Sushi");
  await click("#live");
  await result("not Sushi");
  assert.equal(await page.evaluate(() => window.cameraRequests), 1);
  await pointAt("examples/curry.png");
  await waitForURL(modelURL(curry, base));
  await click("#live");

  // Denial and a permission grant arriving after cancellation must both leave
  // the page usable and release any tracks that arrived late.
  await page.reload();
  await assertCameraNotRequested();
  await page.evaluate(() => { window.mode = "denied"; });
  await click("#live");
  await page.waitForFunction(() => document.querySelector("#camera-status")?.textContent === "Camera unavailable");
  assert.equal(await page.evaluate(() => window.cameraRequests), 1);
  assert.ok(await page.isVisible("#pick"));
  assert.equal(await page.innerText("#live"), "Start camera");
  await page.evaluate(() => { window.mode = "pending"; });
  await click("#live");
  await page.waitForFunction(() => !!window.allowCamera);
  await click("#live");
  await page.evaluate(() => window.allowCamera());
  await page.waitForFunction(() => window.streams.length === 1 && window.stopped());
  assert.equal(await page.locator("#source video").count(), 0);
  await page.setInputFiles("#photo-file", "docs/assets/sample-03.jpg");
  await result("Curry");

  // Blocking workers must not prevent in-camera QR switching.
  await page.evaluate(() => {
    window.mode = "live";
    window.Worker = undefined;
  });
  await click("#live");
  await page.waitForFunction(() => document.querySelector("#image-type").textContent === "Live");
  await pointAt("examples/sushi.png");
  await waitForURL(modelURL(sushi, base));
  await click("#more-open");
  await click("#create-open");
  await assertCameraCleared();
  // Embedded's experimental codes contain raw bytes. Exercise the live
  // scanner offline, with a held code, then switch back to the sample.
  await page.goto(new URL("embedded.html", base).href);
  await click('[data-target="banana"]');
  const bananaCode = await page.getAttribute("#qr", "src");
  await click('[data-target="food"]');
  await click('[data-model="folded"]');
  const binaryCode = await page.getAttribute("#qr", "src");
  await click('[data-model="unary"]');
  await click("#camera");
  await page.waitForSelector("#view video");
  await pointAt(binaryCode);
  await page.waitForSelector('[data-model="folded"][aria-pressed=true]');
  await click('[data-model="packed"]');
  await pointAt("assets/sample-10.jpg");
  await page.waitForFunction(() => document.querySelector("#pick").textContent === "Ramen");
  await pointAt(bananaCode);
  await page.waitForSelector('[data-model="banana-web"][aria-pressed=true]');
  await pointAt("research/banana.png");
  await page.waitForFunction(() => document.querySelector("#pick").textContent === "Banana");
  await pointAt("assets/mug.jpg");
  await page.waitForFunction(() => document.querySelector("#pick").textContent === "not Banana");
  assert.equal(await page.evaluate(() => window.cameraRequests), 1);
  for (const [id, model] of [["crack", crack], ["bolt", bolt]]) {
    await pointAt("examples/" + id + ".png");
    await page.waitForSelector(`[data-model="${id}-cnn"][aria-pressed=true]`);
    await pointAt("assets/" + id + "-1.jpg");
    await page.waitForFunction(name => document.querySelector("#pick").textContent === name, model.name);
  }
  await pointAt("examples/food.png");
  await page.waitForSelector('[data-model="current"][aria-pressed=true]');
  await click("#camera");
  assert.ok(await page.evaluate(() => window.stopped()));
  assert.equal(await page.innerText("#pick"), "Curry");
  assert.deepEqual(errors, []);
  console.log("PASS · live QR switching, thumbnail, camera controls, photo import, offline navigation, permissions");
} finally {
  await browser.close();
}
