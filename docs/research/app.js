import "../offline.js";
import {catalog, tasks, size, percent, payload} from "./catalog.js";
import {makeImage} from "./qr/image.js";
import {reader, decode} from "./reader.js";

const $ = id => document.getElementById(id);
const say = (id, text) => { $(id).textContent = text; };
const best = rows => rows.reduce((a,b) => a.hits > b.hits || (a.hits === b.hits && a.version <= b.version) ? a : b);
const axisTitles = {version:"QR version", limit:"Version limit", original:"Original version", method:"QR version", variant:"Training set"};
const barName = (s,r) => s.axis === "variant" ? r.variant : r[s.axis === "limit" || s.axis === "original" ? "limit" : "version"];
const details = (s,r) => {
  if (s.id === "best" || s.target === "hotdog") return r.source + (r.variant ? " · " + r.variant : "");
  if (s.axis === "limit") return "V" + r.limit + " limit";
  if (s.axis === "original") return "Original V" + r.limit;
  return r.variant || s.label;
};

async function start() {
  const response = await fetch("research/results.json");
  if (!response.ok) throw Error("Missing research data");
  const data = await response.json();
  const {groups, csv} = catalog(data);
  $("csv").href = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8"}));
  const camera = reader(scanned);
  let study, current, position;

  function scanned(bytes) {
    const code = data.weights.indexOf(btoa(String.fromCharCode(...bytes)));
    if (current?.code === code) return current;
    const found = data.sets.find(s => s.rows.some(r => r.code === code));
    // Unlisted model codes update the live reader only. They have no published score.
    if (!found) return;
    const row = found.rows.find(r => r.code === code);
    chart(found, row, true);
    return row;
  }

  function select(index, scanned = false) {
    position = index;
    const {rows, target, axis, id} = study;
    const r = current = rows[index];
    const {total, name, dataset} = tasks[target];
    const qr = makeImage(payload(data.weights[r.code]), r.version, r.alpha);
    const predictor = decode(qr.bytes);
    if (!scanned) camera.activate(predictor, r);
    const version = "V" + r.version + "-M";
    const modules = 17 + 4 * r.version;
    say("model-title", name + " · " + version);
    say("qr-info", modules + " × " + modules + " modules · " + size(r));
    $("qr").src = $("download").href = qr.src;
    $("qr").alt = name + " " + version + " QR";
    $("download").download = ["TensorQR",target,id,index+1,version].join("-") + ".png";
    say("accuracy", percent(r.hits,total));
    say("correct", r.hits + " / " + total + " correct");
    say("size", version + " · " + size(r));
    say("axis", axisTitles[axis]);
    $("previous").disabled = index === 0;
    $("next").disabled = index === rows.length - 1;
    [...$("graph").children].forEach((button,i) => {
      button.setAttribute("aria-pressed", String(i === index));
      $("table").querySelector("tbody").rows[i].toggleAttribute("data-active", i === index);
    });
    const notes = {
      best: "Highest observed score at each actual size, including controls.",
      first: "One model per QR version in the first experiment.",
      revised: "We selected by validation score within each limit. Several limits can use the same QR. V1–V4 reuse the original models.",
      compact: r.was === r.length
        ? "The size and predictions stayed the same."
        : "Same predictions with a shorter encoding. Original V" + r.limit + " used " + r.was + " B.",
      training: "Same 535-weight classifier design. We varied the number and source of training photos.",
      augmentation: "Bars show the original test photos. See the results below for the transformed photos.",
      methods: "Four possible labels. Each bar is a different method, sorted by QR size."
    };
    const context = notes[id] ?? "The five Hot dog runs reuse the same 800 test photos.";
    say("note", details(study,r) + " · " + context);
    say("findings-title", name + " results");
    const split = total / 2;
    const counts = r.perClass
      ? ["Curry","Beef bowl","Cappuccino","Ramen"].map((k,i) => k+" "+r.perClass[i]+"/"+[40,29,31,40][i]).join(" · ")
      : r.tp + "/" + split + " positives detected and " + r.tn + "/" + split + " negatives rejected.";
    say("breakdown", version + " · " + dataset + " · " + counts);
    let extra = "";
    if (r.other != null) {
      const [set,n] = target === "banana" ? ["COCO",256] : ["Second food dataset",499];
      extra = set + " · " + r.other + "/" + n + " correct (" + percent(r.other,n) + ").";
    }
    if (r.stress) extra = target === "banana" ? "Grayscale test · " + r.stress[0] + "/256 correct."
      : "1.2× zoom · " + ["Center","Left","Right"].map((k,i)=>k+" "+r.stress[i]+"/256").join(" · ");
    say("external", extra);
    const hash = "#" + [target,id,index+1].join("/");
    if (location.hash !== hash) history.replaceState(null, "", hash);
  }

  function chart(set, pick = best(set.rows), scanned = false) {
    study = set;
    const {target, rows, axis} = set;
    const {total} = tasks[target];
    for (const b of $("targets").children) b.setAttribute("aria-pressed", String(b.dataset.target === target));
    $("experiment").replaceChildren(...groups[target].map(s => new Option(s.label, s.id)));
    $("experiment").value = set.id;
    $("experiment").disabled = groups[target].length === 1;
    $("goal").hidden = $("goal-key").hidden = target === "food";
    $("graph").replaceChildren();
    const table = $("table").querySelector("table");
    table.tHead.replaceChildren();
    const header = table.tHead.insertRow();
    for (const name of ["Experiment","Actual QR","Size","Correct","Accuracy"]) {
      const th = document.createElement("th");
      th.textContent = name;
      header.append(th);
    }
    table.tBodies[0].replaceChildren();
    rows.forEach((r,i) => {
      const b = document.createElement("button");
      const bar = document.createElement("i"), label = document.createElement("span");
      const score = percent(r.hits,total);
      b.title = details(set,r) + " · V" + r.version + " · " + score;
      b.setAttribute("aria-label", b.title);
      label.textContent = barName(set,r);
      bar.style.height = (r.hits / total * 200 - 100) + "%";
      b.append(bar,label);
      b.onclick = () => select(i);
      $("graph").append(b);
      const tr = table.tBodies[0].insertRow();
      const link = document.createElement("button");
      link.textContent = details(set,r);
      link.onclick = () => {
        select(i);
        b.focus({preventScroll:true});
        $("targets").scrollIntoView();
      };
      tr.insertCell().append(link);
      for (const x of ["V"+r.version+"-M", size(r), r.hits+"/"+total,score]) tr.insertCell().textContent = x;
    });
    select(rows.indexOf(pick), scanned);
  }
  function route() {
    const [target,id,n] = location.hash.slice(1).split("/");
    const list = Object.hasOwn(groups,target) ? groups[target] : groups.banana;
    const set = list.find(s=>s.id===id) || list[0];
    const jump = target === "try";
    if (target === "lessons") {
      if (!study) chart(set);
      history.replaceState(null, "", "#lessons");
      $("lessons").scrollIntoView();
      return;
    }
    if (!jump || !study) chart(set,set.rows[Number(n)-1]);
    if (jump) $("try").scrollIntoView();
    else if (target && document.readyState === "complete") $("targets").scrollIntoView();
  }
  $("experiment").onchange = e => chart(groups[study.target].find(s => s.id === e.target.value));
  for (const b of $("targets").children) b.onclick = () => chart(groups[b.dataset.target][0]);
  $("previous").onclick = () => select(position - 1);
  $("next").onclick = () => select(position + 1);
  $("graph").onkeydown = event => {
    if (!["ArrowLeft","ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const i = Math.max(0, Math.min(study.rows.length - 1, position + (event.key === "ArrowLeft" ? -1 : 1)));
    select(i);
    $("graph").children[i].focus();
  };
  $("zoom").onclick = () => {
    $("enlarged").querySelector("img").src = $("qr").src;
    $("enlarged").showModal();
  };
  $("enlarged").onclick = () => $("enlarged").close();
  document.querySelector('a[href="#try"]').onclick = e => {
    e.preventDefault();
    $("try").scrollIntoView({block:"center"});
    $("camera").focus({preventScroll:true});
  };
  $("phone-qr").src = makeImage(new TextEncoder().encode("https://kantoyamamoto.github.io/TensorQR/research.html#try"), 4).src;
  $("loading").hidden = true;
  $("lab").hidden = false;
  addEventListener("hashchange", route);
  route();
  camera.sample(study.target);
}

start().catch(error => {
  console.error(error);
  $("loading").hidden = false;
  say("loading", "Could not load the experiments. Reconnect and reload the page.");
});
