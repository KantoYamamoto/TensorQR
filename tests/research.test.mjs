import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {catalog,payload,tasks} from "../docs/research/catalog.js";
import {decode} from "../docs/research/reader.js";
import {makeQR} from "../docs/research/qr/write.js";
import {decodeMatrix,readQR} from "../docs/research/qr/read.js";

const data = JSON.parse(readFileSync(new URL("../docs/research/results.json",import.meta.url)));
const {groups,csv} = catalog(data);

test("All measured Research models fit, decode from pixels and classify offline", () => {
  const ids = new Set();
  for (const s of data.sets) for (const r of s.rows) {
    const b = payload(data.weights[r.code]);
    const {bits,size} = makeQR(b, r.version, r.alpha);
    assert.equal(size, 17 + 4*r.version);
    assert.deepEqual(decodeMatrix(bits,size),b);
    if (r.version > 1) assert.throws(()=>makeQR(b,r.version-1,r.alpha));
    if (r.tp != null) assert.equal(r.tp + r.tn,r.hits);
    else assert.equal(r.perClass.reduce((a,b)=>a+b,0),r.hits);
    if (ids.has(r.code)) continue;
    ids.add(r.code);
    const width = 4 * (size+8);
    const rgba = new Uint8Array(4*width**2).fill(255);
    for (let y=0;y<size*4;y++) for(let x=0;x<size*4;x++){
      if (bits[(y>>2)*size+(x>>2)]) {
        const p = 4 * ((y+16)*width+x+16);
        rgba.fill(0,p,p+3);
      }
    }
    const scanned = readQR(rgba,width,width);
    assert.deepEqual(scanned,b);
    const model = decode(scanned);
    assert.equal(model.model.name,tasks[s.target].name);
    const {score,label} = model.classify(new Uint8Array(3*(model.model.side??96)**2).fill(100));
    assert(Number.isFinite(score) && label);
  }
  assert.equal(ids.size,200);
});

test("The chart uses actual versions, and export retains every trial", () => {
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length,238);
  for (const line of lines) assert.equal(line.split(",").length,lines[0].split(",").length);
  for(const [target,v,hits] of [["banana",19,227],["mug",16,207],["hotdog",14,718]]) {
    const [best,...sets] = groups[target];
    assert.equal(best.rows.length,20);
    for (const [i,r] of best.rows.entries()) {
      assert.equal(r.version,20-i);
      const same = sets.flatMap(s=>s.rows).filter(x=>x.version===r.version);
      assert.equal(r.hits,Math.max(...same.map(x=>x.hits)));
    }
    assert.equal(best.rows[20-v].hits,hits);
  }
  assert.equal(groups.food[0].rows.length,10);
  assert.throws(()=>decode(new TextEncoder().encode("https://example.org")));
});

test("Both 96 px Hot dog runs reuse the 32 px full-frame model at V1", () => {
  const versionOne = id => groups.hotdog.find(s => s.id === id).rows.find(r => r.version === 1);
  const {code} = versionOne("full");
  const {model} = decode(payload(data.weights[code]));
  assert.equal(model.side, 32);
  assert.equal(model.full, true);
  for (const id of ["refit", "fine"]) {
    assert.equal(versionOne(id).code, code);
    const run = groups.hotdog.find(s => s.id === id);
    for (const row of run.rows) {
      const {side} = decode(payload(data.weights[row.code])).model;
      assert.ok(csv.includes(`Hot dog,${run.label},V${row.version} uses ${side} × ${side} px,`));
    }
  }
});
