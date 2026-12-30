import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchGallery, issuesURL, submissionURL } from "../docs/gallery.js";
import { createFour, createTarget, encodeForIPhone } from "../docs/model.js";
import { modelURL } from "../docs/qr.js";
import { curry, hotdog } from "../docs/samples.js";
import { dishes } from "./legacy-dishes.mjs";

const pages = "https://kantoyamamoto.github.io/TensorQR/";
const repo = "https://github.com/KantoYamamoto/TensorQR/issues";

function issue(number, model = curry) {
  return {
    number, state: "open", user: { login: "Test-123" },
    title: `[TensorQR] ${model.name}`,
    body: modelURL(model, pages)
  };
}

test("submission opens a draft on the fixed repository without a request or photo", t => {
  const request = t.mock.method(globalThis, "fetch", () => assert.fail("unexpected request"));
  const model = { ...dishes, name: "赤 & 青 + 白?", photo: "private.jpg" };
  const draft = new URL(submissionURL(model));
  assert.equal(issuesURL, repo);
  assert.equal(draft.origin + draft.pathname, repo + "/new");
  assert.equal(draft.hash, "");
  assert.deepEqual([...draft.searchParams], [
    ["title", "[TensorQR] 赤 & 青 + 白?"],
    ["body", modelURL({ ...dishes, name: model.name }, pages)]
  ]);
  assert.equal(request.mock.callCount(), 0);
  assert.throws(() => submissionURL({ ...curry, name: "@test" }), /mentions/);
  assert.throws(() => submissionURL({ ...curry, name: "title\nbody" }));
  assert.throws(() => submissionURL({ ...curry, labels: ["<b>赤</b>", "青"] }), /tags/);
});

test("gallery drafts round-trip the same target with and without a Maybe threshold", async t => {
  const models = [
    createTarget("Hot dog", -0.01, hotdog.weights, -0.11),
    createTarget("Hot dog", -0.01, hotdog.weights)
  ];
  const issues = models.map((model, index) => {
    const draft = new URL(submissionURL(model)).searchParams;
    assert.equal(draft.get("title"), "[TensorQR] Hot dog");
    assert.ok(draft.get("body").startsWith(pages + "#TQR2:"));
    return { number: index + 1, state: "open", user: { login: "Test-123" }, ...Object.fromEntries(draft) };
  });
  assert.notEqual(issues[0].body, issues[1].body);
  t.mock.method(globalThis, "fetch", async () => Response.json(issues));
  const items = await fetchGallery();
  assert.deepEqual(items.map(item => item.model), models);
});

test("the gallery keeps four-class CNNs distinct from older palette models with the same name", async t => {
  const model = createFour(dishes.name, dishes.labels, curry.weights + hotdog.weights.slice(-27));
  const draft = Object.fromEntries(new URL(submissionURL(model)).searchParams);
  assert.ok(draft.body.startsWith(pages + "#TQR3:"));
  const post = { ...issue(7), ...draft };
  t.mock.method(globalThis, "fetch", async () => Response.json([post, issue(6, dishes)]));
  assert.deepEqual((await fetchGallery()).map(item => item.model), [model, dishes]);
});

test("previously published TQR1 label pairs still open after compact encoding", async t => {
  const post = { ...issue(5), body: pages + "#" + encodeForIPhone(curry) };
  t.mock.method(globalThis, "fetch", async () => Response.json([post]));
  const items = await fetchGallery();
  assert.deepEqual(items.map(item => item.model), [curry]);
});

test("gallery reads one public page, returns at most 100 entries and reconstructs issue URLs", async t => {
  const issues = Array.from({ length: 101 }, (_, i) => issue(200 - i, i ? curry : dishes));
  issues[0].body = "説明\r\n\r\n" + issues[0].body + "\r\n";
  issues[0].html_url = "https://example.org/";
  const request = t.mock.method(globalThis, "fetch", async () => Response.json(issues));
  const items = await fetchGallery();
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  const endpoint = new URL(url);
  assert.equal(endpoint.origin + endpoint.pathname, "https://api.github.com/repos/KantoYamamoto/TensorQR/issues");
  assert.deepEqual(Object.fromEntries(endpoint.searchParams), {
    state: "open", sort: "created", direction: "desc", per_page: "100"
  });
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.equal(options.redirect, "error");
  assert.equal(items.length, 100);
  assert.deepEqual(items[0], { model: dishes, author: "Test-123", issueURL: repo + "/200" });
  assert.deepEqual(items.at(-1), { model: curry, author: "Test-123", issueURL: repo + "/101" });
});

test("unrelated issues and malformed links are skipped without hiding valid posts", async t => {
  const ok = issue(8);
  const rejected = [
    null, {}, { ...ok, state: "closed" }, { ...ok, pull_request: {} }, { ...ok, user: null },
    ...[0, -2, "1", 1.5, 2 ** 53].map(number => ({ ...ok, number })),
    ...["", "a--b", "-user", "<span>", "a".repeat(40)].map(login => ({ ...ok, user: { login } })),
    ...[
      null, "TQR1:AAAA", pages + "#TQR1:AAAA", pages + "#TQR1:" + "A".repeat(1500),
      ok.body.replace(pages, "https://example.org/"), ok.body + "?source=x",
      ok.body.replace(pages, pages + "other/"), ">" + ok.body, ok.body + "\n" + ok.body
    ].map(body => ({ ...ok, body })),
    { ...ok, title: "[TensorQR] 別の分類器" },
    issue(9, { ...dishes, name: "<b>料理</b>" }),
    issue(10, { ...curry, labels: ["[link](https://example.org)", "B"] })
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json([...rejected, ok]));
  assert.deepEqual(await fetchGallery(), [{ model: curry, author: "Test-123", issueURL: repo + "/8" }]);
});

test("empty galleries and errors are distinct and no server messages reach the UI", async t => {
  const responses = [
    Response.json([]), Response.json({}, { status: 403 }), Response.json({}), new Response("error")
  ];
  t.mock.method(globalThis, "fetch", async () => {
    if (!responses.length) throw new Error("private network error");
    return responses.shift();
  });
  assert.deepEqual(await fetchGallery(), []);
  for (let i = 0; i < 4; i++) await assert.rejects(fetchGallery(), /Couldn’t load models from GitHub/);
});
