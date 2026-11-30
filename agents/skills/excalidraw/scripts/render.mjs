// Renders or extracts one Excalidraw diagram with the scene embedded. Runs in
// the container; the host helper (./excalidraw) picks every path.
//
//   render.mjs render <input.json|.excalidraw> <diagram.excalidraw.svg|png> <preview.png> [--theme auto|light|dark] [--fit default|slide|github|doc]
//   render.mjs extract <diagram.svg|png|.excalidraw> <scene.json>

import { setAssetPath } from "./globals.mjs";

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { inflateSync } from "node:zlib";

import { GlobalFonts, createCanvas, Image, Path2D } from "@napi-rs/canvas";
import {
  convertToExcalidrawElements,
  exportScene,
} from "@excalidraw/excalidraw";

const fail = (msg) => {
  console.error(`error: ${msg}`);
  process.exit(1);
};
// Errors from inside the bundle can quote their input; keep them short.
const crash = (e) => fail(`render failed: ${String(e?.message ?? e).slice(0, 200)}`);
process.on("uncaughtException", crash);
process.on("unhandledRejection", crash);
// A render takes a second or two; don't let a stuck one hold the container.
setTimeout(() => fail("timed out"), 60_000).unref();

// --- args ----------------------------------------------------------------------------

const [mode, ...args] = process.argv.slice(2);
const [input, output] = args;
const preview = mode === "render" ? args[2] : undefined;
const rest = args.slice(mode === "render" ? 3 : 2);
const opts = {};
for (let i = 0; i < rest.length; i++) {
  if (["--theme", "--fit"].includes(rest[i]) && rest[i + 1] !== undefined) opts[rest[i]] = rest[++i];
  else fail(`bad option: ${rest[i]}`);
}
if (!["render", "extract"].includes(mode) || !output || (mode === "render" && !preview)) fail("bad arguments");
if (mode === "extract" && rest.length) fail("options only go with render");

const parseJson = (text, what) => {
  try {
    return JSON.parse(text);
  } catch {
    fail(`${what} is not valid JSON`);
  }
};
const isScene = (scene) => scene?.type === "excalidraw" && Array.isArray(scene.elements);

// --- extract -------------------------------------------------------------------------

const MAX_SCENE = 64 * 1024 * 1024;
const decodeEncoded = (data) => {
  if (!("encoded" in data)) return data; // legacy, un-encoded scene
  const bytes = Buffer.from(String(data.encoded), "latin1");
  return JSON.parse((data.compressed ? inflateSync(bytes, { maxOutputLength: MAX_SCENE }) : bytes).toString());
};

const decodePng = (buf) => {
  for (let o = 8; o + 8 <= buf.length; ) {
    const len = buf.readUInt32BE(o);
    if (o + 12 + len > buf.length) break;
    if (buf.toString("latin1", o + 4, o + 8) === "tEXt") {
      const chunk = buf.subarray(o + 8, o + 8 + len);
      const nul = chunk.indexOf(0);
      if (nul !== -1 && chunk.toString("latin1", 0, nul) === "application/vnd.excalidraw+json") {
        return decodeEncoded(JSON.parse(chunk.toString("latin1", nul + 1)));
      }
    }
    o += 12 + len;
  }
  return undefined;
};

const decodeSvg = (text) => {
  const m = text.match(/<!-- payload-start -->\s*(.+?)\s*<!-- payload-end -->/s);
  if (!m) return undefined;
  const version = text.match(/<!-- payload-version:(\d+) -->/)?.[1] ?? "1";
  const json = Buffer.from(m[1], "base64").toString(version === "1" ? "utf8" : "latin1");
  return decodeEncoded(JSON.parse(json));
};

if (mode === "extract") {
  const buf = readFileSync(input);
  let scene;
  try {
    if (input.endsWith(".png")) scene = decodePng(buf);
    else if (input.endsWith(".svg")) scene = decodeSvg(buf.toString("utf8"));
    else scene = JSON.parse(buf.toString("utf8"));
  } catch {
    fail("the file has a corrupt or oversized embedded scene");
  }
  if (scene === undefined) fail("the file has no embedded Excalidraw scene");
  if (!isScene(scene)) fail("the file is not a valid Excalidraw scene");
  writeFileSync(output, JSON.stringify(scene, null, 2) + "\n");
  process.exit(0);
}

// --- render options ------------------------------------------------------------------

const target = output;
// auto (default): an SVG that is light, and switches to Excalidraw's dark look
const theme = opts["--theme"] ?? "auto";
if (!["auto", "light", "dark"].includes(theme)) fail(`--theme must be auto, light or dark`);
// Where the diagram will be shown. `box` is the space scaled down to fit
const SCREEN = { box: [830, Infinity], minText: 14, unit: "px" };
const FITS = {
  default: { ...SCREEN, ratio: [1.2, 2], maxHeight: 700 },
  slide: { box: [880, 470], minText: 18, unit: "pt", ratio: [1.4, 2.1] },
  github: { ...SCREEN, maxHeight: 700 },
  doc: SCREEN,
};
const fit = opts["--fit"] ?? "default";
if (!Object.hasOwn(FITS, fit)) fail(`--fit must be ${Object.keys(FITS).join(", ")}`);

// --- fonts -------------------------------------------------------------------

const pkgDir = join(dirname(new URL(import.meta.url).pathname), "..", "node_modules", "@excalidraw", "excalidraw", "dist", "prod");
const fontsDir = join(pkgDir, "fonts");
const FAMILY = {
  ComicShanns: "Comic Shanns",
  Lilita: "Lilita One",
  Liberation: "Liberation Sans",
};
for (const dir of readdirSync(fontsDir)) {
  for (const file of readdirSync(join(fontsDir, dir))) {
    if (/\.(woff2|ttf|otf)$/.test(file)) {
      GlobalFonts.registerFromPath(join(fontsDir, dir, file), FAMILY[dir] ?? dir);
    }
  }
}
setAssetPath(pkgDir);

// --- arrows ------------------------------------------------------------------

// Where the ray from a shape's center towards `toward` leaves its outline.
const edgePoint = (el, toward) => {
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const dx = toward[0] - cx;
  const dy = toward[1] - cy;
  if (!dx && !dy) return [cx, cy];
  const rx = el.width / 2;
  const ry = el.height / 2;
  let t;
  if (el.type === "ellipse") {
    t = 1 / Math.hypot(dx / rx, dy / ry);
  } else if (el.type === "diamond") {
    t = 1 / (Math.abs(dx) / rx + Math.abs(dy) / ry);
  } else {
    t = Math.min(dx ? rx / Math.abs(dx) : Infinity, dy ? ry / Math.abs(dy) : Infinity);
  }
  return [cx + dx * t, cy + dy * t];
};
const center = (el) => [el.x + el.width / 2, el.y + el.height / 2];

const routeArrows = (skeleton, laidOut) => {
  const byId = new Map(laidOut.map((el) => [el.id, el]));
  for (const el of skeleton) {
    if (el.type !== "arrow" || el.points) continue;
    const from = byId.get(el.start?.id);
    const to = byId.get(el.end?.id);
    if (!from || !to) continue;
    const [sx, sy] = edgePoint(from, center(to));
    const [ex, ey] = edgePoint(to, center(from));
    // excalidraw replaces a width of 0 with its default (100), which would
    // slant a vertical arrow
    Object.assign(el, { x: sx, y: sy, width: ex - sx || 0.001, height: ey - sy });
  }
  return skeleton;
};

// Give unnamed arrows an id that says what they connect
const nameArrows = (skeleton) => {
  const used = new Set(skeleton.map((el) => el.id));
  for (const el of skeleton) {
    if (el.type !== "arrow" || el.id) continue;
    const base = `${el.start?.id ?? "free"}->${el.end?.id ?? "free"}`;
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}#${n}`;
    used.add(id);
    el.id = id;
  }
};

// --- convert -----------------------------------------------------------------

const src = parseJson(readFileSync(input, "utf8"), "the input");
if (src === null || typeof src !== "object") fail("input must be { \"elements\": [...] } or a full scene");
let elements;
// arrow ends the skeleton asked to bind: [arrow id, "start"|"end", shape id]
const requested = [];
if (src.type === "excalidraw") {
  if (!isScene(src)) fail("the input is not a valid Excalidraw scene");
  elements = src.elements;
} else {
  const skeleton = src.elements ?? src;
  if (!Array.isArray(skeleton)) fail("input must be { \"elements\": [...] } or a full scene");
  nameArrows(skeleton);
  const ids = new Set(skeleton.map((el) => el.id));
  for (const el of skeleton) {
    if (el.type !== "arrow") continue;
    for (const end of ["start", "end"]) {
      const shape = el[end]?.id;
      if (shape === undefined) continue;
      // excalidraw would carry on and produce broken geometry
      if (!ids.has(shape)) fail(`arrow "${el.id}": ${end} id "${shape}" doesn't match any element`);
      requested.push([el.id, end, shape]);
    }
  }
  // pass 1 sizes shapes around their labels (snugly, so pad them)
  // pass 2 routes arrows between the final shapes
  const laidOut = convertToExcalidrawElements(
    structuredClone(skeleton).map((el) =>
      el.type === "arrow" ? { ...el, start: undefined, end: undefined } : el,
    ),
    { regenerateIds: false },
  );
  const byId = new Map(laidOut.map((el) => [el.id, el]));
  const final = structuredClone(skeleton);
  for (const el of final) {
    const sized = byId.get(el.id);
    if (!sized || !el.label || el.width != null || el.height != null) continue;
    // excalidraw already grows ellipses/diamonds to fit; only pad
    Object.assign(el, { width: sized.width + 48, height: sized.height + 32 });
    Object.assign(sized, { width: el.width, height: el.height });
  }
  elements = convertToExcalidrawElements(routeArrows(final, laidOut), { regenerateIds: false });
}

const data = {
  elements,
  appState: { viewBackgroundColor: "#ffffff", ...(src.appState ?? {}) },
  files: src.files ?? {},
};
const environment = {
  createCanvas: () => createCanvas(1, 1),
  createImage: () => new Image(),
  createPath: (d) => new Path2D(d),
  document: globalThis.document,
  loadFonts: async () => {},
};
const PADDING = 20;
const config = {
  embedScene: true,
  environment,
  theme: theme === "auto" ? "light" : theme,
  exportPadding: PADDING,
};

const AUTO_THEME_CSS =
  "<style class=\"auto-theme\">@media (prefers-color-scheme: dark) {" +
  " svg { filter: invert(93%) hue-rotate(180deg); } }</style>";
const withAutoTheme = (svg) => svg.replace(/<svg\b[^>]*>/, (open) => open + AUTO_THEME_CSS);

// --- export ------------------------------------------------------------------

const writePng = async (file) => {
  const blob = await exportScene({ type: "png", data, config: { ...config, scale: 2 } });
  writeFileSync(file, Buffer.from(await blob.arrayBuffer()));
};

if (target.endsWith(".svg")) {
  const svg = await exportScene({ type: "svg", data, config });
  writeFileSync(target, theme === "auto" ? withAutoTheme(svg.outerHTML) : svg.outerHTML);
} else {
  await writePng(target);
}
await writePng(preview);

const finalById = new Map(elements.map((el) => [el.id, el]));
for (const [arrow, end, shape] of requested) {
  if (finalById.get(arrow)?.[`${end}Binding`]?.elementId !== shape) {
    console.error(`warning: arrow "${arrow}": ${end} is not bound to "${shape}"`);
  }
}

const xs = [];
const ys = [];
const fontSizes = [];
for (const el of elements) {
  if (el.isDeleted) continue;
  if (el.type === "text") fontSizes.push(el.fontSize);
  const pts = el.points ?? [[0, 0], [el.width, el.height]];
  for (const [px, py] of pts) {
    xs.push(el.x + px);
    ys.push(el.y + py);
  }
}
const w = Math.round(Math.max(...xs) - Math.min(...xs)) + 2 * PADDING;
const h = Math.round(Math.max(...ys) - Math.min(...ys)) + 2 * PADDING;
const { box, minText, unit, ratio, maxHeight } = FITS[fit];
// slides scale to fill their space; web pages never enlarge an image
const scale = Math.min(box[0] / w, box[1] / h, unit === "pt" ? Infinity : 1);
const shape = w / h;
const text = fontSizes.length ? Math.min(...fontSizes) * scale : undefined;
const shown = `${Math.round(w * scale)}x${Math.round(h * scale)}${unit}`;
console.error(
  `size: ${w}x${h} (${shape.toFixed(2)}:1); fit ${fit}: shown at ${shown}` +
    (text === undefined ? "" : `, smallest text ${text.toFixed(1)}${unit}`),
);
if (text < minText) {
  console.error(`warning: text too small for ${fit} (under ${minText}${unit}): shrink the canvas or enlarge the text`);
}
if (ratio && (shape < ratio[0] || shape > ratio[1])) {
  const problem = shape < ratio[0] ? "too tall" : "too wide";
  console.error(`warning: ${problem} for ${fit} (aim for ${ratio[0]}:1 to ${ratio[1]}:1)`);
}
if (maxHeight && h * scale > maxHeight) {
  console.error(`warning: shown over ${maxHeight}px tall, so readers have to scroll`);
}

process.exit(0);
