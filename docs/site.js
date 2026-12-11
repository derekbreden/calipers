// Seven-segment readouts, copy buttons, and the live bench in the hero.

const SEGMENTS = {
  "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc",
  "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg", "-": "g", " ": "",
};

function horizontal(x0, x1, y, h) {
  const g = 0.7;
  return `${x0 + g},${y} ${x0 + g + h},${y - h} ${x1 - g - h},${y - h} ${x1 - g},${y} ${x1 - g - h},${y + h} ${x0 + g + h},${y + h}`;
}

function vertical(x, y0, y1, h) {
  const g = 0.7;
  return `${x},${y0 + g} ${x + h},${y0 + g + h} ${x + h},${y1 - g - h} ${x},${y1 - g} ${x - h},${y1 - g - h} ${x - h},${y0 + g + h}`;
}

function digitShapes(x) {
  const h = 1.35, l = x + 2, r = x + 12;
  return {
    a: horizontal(l, r, 2, h), g: horizontal(l, r, 12, h), d: horizontal(l, r, 22, h),
    f: vertical(l, 2, 12, h), b: vertical(r, 2, 12, h), e: vertical(l, 12, 22, h), c: vertical(r, 12, 22, h),
  };
}

// Draws `text` (digits, minus, point, space) as a seven-segment display.
export function sevenSegment(text) {
  let x = 0;
  const parts = [];
  for (const ch of text) {
    if (ch === ".") {
      parts.push(`<circle cx="${x + 1.2}" cy="22" r="1.5" class="on"/>`);
      x += 4.5;
      continue;
    }
    const lit = SEGMENTS[ch];
    if (lit === undefined) return null;
    const shapes = digitShapes(x);
    for (const [name, points] of Object.entries(shapes)) {
      parts.push(`<polygon points="${points}" class="${lit.includes(name) ? "on" : "off"}"/>`);
    }
    x += 17;
  }
  const width = Math.max(x - 3, 1);
  return `<svg viewBox="0 0 ${width} 24" role="presentation" focusable="false"><style>.on{fill:#17211c}.off{fill:#17211c;opacity:.07}</style>${parts.join("")}</svg>`;
}

// Shows `text` in a readout as seven-segment digits, keeping the text for screen readers.
export function setDigits(el, text) {
  const svg = sevenSegment(text);
  el.setAttribute("aria-label", text);
  if (svg) el.innerHTML = svg;
  else el.textContent = text;
}

for (const el of document.querySelectorAll(".lcd .digits")) setDigits(el, el.textContent.trim());

for (const button of document.querySelectorAll(".cmd button")) {
  button.addEventListener("click", async () => {
    const text = button.parentElement.querySelector("code").textContent;
    try {
      await navigator.clipboard.writeText(text);
      const was = button.textContent;
      button.textContent = "Copied";
      setTimeout(() => { button.textContent = was; }, 1200);
    } catch {
      button.textContent = "Select and copy";
    }
  });
}

// The bench in the hero: click two parts, and the engine compiled to WebAssembly answers here.
async function startBench(root) {
  const viewer = root.querySelector("calipers-viewer");
  const el = (id) => root.querySelector("#" + id);
  const note = el("bench-note");
  const pair = ["motor", "cover"];
  let turn = 0;
  let scene = null;
  let names = [];

  const loaded = new Promise((resolve) => viewer.addEventListener("load", resolve, { once: true }));
  try {
    const [{ Calipers }, bytes] = await Promise.all([
      import("./wasm/calipers.js"),
      fetch(viewer.getAttribute("src")).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status} for the scene file`);
        return r.arrayBuffer();
      }),
    ]);
    const engine = await Calipers.load();
    scene = engine.open(new Uint8Array(bytes));
    names = scene.info().solids.map((s) => s.name);
  } catch (error) {
    note.textContent = `The in-page engine did not start (${error.message}). The reply shown was captured from the command line.`;
    return;
  }

  const show = (label, value, unit, command, reply) => {
    el("bench-what").textContent = label;
    setDigits(el("bench-digits"), value);
    el("bench-unit").textContent = unit;
    el("bench-cmd").textContent = command;
    el("bench-reply").textContent = JSON.stringify(reply.ok ? reply.result.data : reply, null, 1);
  };

  const ask = () => {
    const [a, b] = pair;
    let reply = scene.ask({ op: "gap", a, b });
    if (!reply.ok) {
      show(`GAP ${a} → ${b}`, "-", "", `calipers gap ${a} ${b}`, reply);
      return;
    }
    const gap = reply.result.data.gap;
    if (gap.intersection_volume_mm3 > 1e-6) {
      reply = scene.ask({ op: "overlap", a, b });
      const volume = reply.ok ? reply.result.data.volume_mm3 : gap.intersection_volume_mm3;
      show(`OVERLAP ${a} ∩ ${b}`, volume.toFixed(3), "mm³", `calipers overlap ${a} ${b}`, reply);
    } else if (typeof gap.clearance_mm === "number") {
      show(`GAP ${a} → ${b}`, gap.clearance_mm.toFixed(3), "mm", `calipers gap ${a} ${b}`, reply);
    } else {
      show(`GAP ${a} → ${b}`, "-", "", `calipers gap ${a} ${b}`, reply);
    }
    el("bench-file").textContent = `Answered here in ${reply.elapsed_ms.toFixed(1)} ms from scene ${reply.result.digest.slice(0, 12)}, the digest the command line prints for the same file.`;
  };

  const paint = () => {
    viewer.clear();
    viewer.highlight(pair);
    viewer.xray(names.filter((name) => !pair.includes(name)));
  };

  viewer.addEventListener("select", ({ detail }) => {
    if (!detail.solid || pair.includes(detail.solid)) return;
    pair[turn] = detail.solid;
    turn = 1 - turn;
    ask();
    paint();
  });

  await loaded;
  ask();
  paint();
}

const bench = document.getElementById("bench");
if (bench) startBench(bench);

// The pointing demo: a click writes a pick, and the page shows what the file records about it.
function describePick(detail) {
  const face = Array.isArray(detail.face) ? detail.face.join(" | ") : detail.face;
  const lines = [`solid    ${detail.solid ?? "none"}`, `face     ${face ?? "none stated by this file"}`];
  if (detail.sources === null) {
    lines.push("made by  this file records no source lines");
  } else {
    let lead = "made by  ";
    for (const record of detail.sources) {
      if (!record || !record.src) {
        lines.push(`${lead}unknown`);
      } else {
        lines.push(`${lead}${record.op ?? "?"} at ${record.src}`);
        if (record.via) lines.push(`         through ${record.via.op ?? "?"} at ${record.via.src ?? "an unknown source"}`);
      }
      lead = "         ";
    }
  }
  return lines.join("\n");
}

function startPoint(viewer) {
  const text = document.getElementById("point-text");
  const says = document.getElementById("point-says");
  const start = viewer.getAttribute("find");
  viewer.addEventListener("pick", ({ detail }) => {
    text.textContent = detail.text;
    says.textContent = describePick(detail);
  });
  const light = document.getElementById("point-find");
  light.addEventListener("click", () => {
    const found = viewer.find(light.dataset.find, { az: 20, el: 35 });
    if (found && found.found === false) light.textContent = "The viewer could not find that pick";
  });
  document.getElementById("point-reset").addEventListener("click", () => viewer.find(start, { az: 200, el: 20 }));
}

const pointViewer = document.getElementById("point-viewer");
if (pointViewer) startPoint(pointViewer);
