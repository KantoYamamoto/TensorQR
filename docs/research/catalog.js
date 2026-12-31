export const tasks = {
  banana: {name: "Banana", total: 256, dataset: "Open Images"},
  mug: {name: "Mug", total: 256, dataset: "Open Images"},
  hotdog: {name: "Hot dog", total: 800, dataset: "D2L"},
  food: {name: "Food & drink", total: 140, dataset: "Four-way test"}
};
export const percent = (hits, total) => (100 * hits / total).toFixed(2) + "%";
export const payload = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
export const size = row => row.length + (row.alpha ? " chars" : " B");

export function catalog({weights, sets}) {
  const groups = {};
  const csv = [["task","experiment","condition","qr_version","correction","mode","length","length_unit",
    "correct","total","percent","positive_correct","negative_correct","second_correct","second_total",
    "uncompressed_bytes","grayscale_correct","zoom_center_correct","zoom_left_correct","zoom_right_correct",
    "curry_correct","beef_bowl_correct","cappuccino_correct","ramen_correct"]];
  for (const set of sets) {
    // The two high-resolution Hot dog runs fall back to the 32 px model at V1.
    // Keep the experiment name stable and show the input size for each QR.
    const mixedInput = set.target === "hotdog" && ["refit", "fine"].includes(set.id);
    if (mixedInput) set.label = set.label.split(" · ")[0];
    const {target, label, rows} = set;
    (groups[target] ??= []).push(set);
    const {name, total} = tasks[target];
    for (const r of rows) {
      if (mixedInput) {
        const side = r.version === 1 ? 32 : 96;
        r.variant = `V${r.version} uses ${side} × ${side} px`;
      }
      r.length = payload(weights[r.code]).length;
      r.source = label;
      const alt = r.other == null ? "" : target === "banana" ? 256 : 499;
      csv.push([name,label,r.variant ?? "V" + (r.limit ?? r.version),r.version,"M",r.alpha?"alphanumeric":"byte",
        r.length,r.alpha?"chars":"bytes",r.hits,total,percent(r.hits,total),r.tp,r.tn,r.other,alt,r.was,
        target === "banana" ? r.stress?.[0] : "", ...((target === "mug" && r.stress) || Array(3)),
        ...(r.perClass || Array(4))]);
    }
  }
  // Observed maxima are a browsing aid only. Each original series stays intact.
  for (const [target, studies] of Object.entries(groups)) {
    if (target === "food") continue;
    const bySize = new Map();
    for (const r of studies.flatMap(s => s.rows)) {
      const current = bySize.get(r.version);
      if (!current || r.hits > current.hits || (r.hits === current.hits && r.length < current.length)) {
        bySize.set(r.version, r);
      }
    }
    const rows = [...bySize.values()].sort((a,b) => b.version - a.version);
    studies.unshift({target,id:"best",label:"Best by size",axis:"version",rows});
  }
  return {groups, csv: csv.map(row => row.join(",")).join("\r\n") + "\r\n"};
}
