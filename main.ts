// Cutest Cat Photo Contest — entry generator.
// Draws one original cute cat illustration (an orange tabby kitten
// sitting in a sunlit window) and writes it to entry.png inside the
// output directory make.fun provides. Pure Node standard library:
// software rasteriser + hand-rolled PNG encoder, no packages, no
// network, no downloaded assets. Fully deterministic.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

// Everything tunable about the portrait lives in one config object, so
// the canvas, the palette, the output name and the gate limits are easy
// to audit together.
const portrait = {
  width: 1024,
  height: 1024,
  // 2x supersampling: the picture is painted at 2048x2048 and averaged
  // down, which gives smooth edges without any external library.
  supersample: 2,
  fileName: "entry.png",
  maxBytes: 1048576,
  palette: {
    wallTop: [255, 233, 201] as const,
    wallBottom: [255, 214, 168] as const,
    skyTop: [168, 214, 245] as const,
    skyBottom: [216, 236, 248] as const,
    frame: [255, 250, 242] as const,
    sill: [214, 164, 110] as const,
    floor: [232, 190, 138] as const,
    floorLine: [205, 158, 105] as const,
    rugOuter: [246, 183, 140] as const,
    rugInner: [250, 205, 165] as const,
    fur: [245, 161, 66] as const,
    furDark: [217, 127, 43] as const,
    cream: [255, 227, 179] as const,
    pink: [232, 122, 138] as const,
    blush: [245, 150, 150] as const,
    iris: [74, 150, 90] as const,
    leaf: [74, 140, 78] as const,
    leafLight: [104, 170, 95] as const,
    pot: [205, 105, 70] as const,
    hill: [139, 196, 120] as const,
    sun: [255, 214, 90] as const,
  },
};

type Rgb = readonly [number, number, number];
type Pt = readonly [number, number];

// The paint buffer: three bytes per pixel, supersampled resolution.
const innerW = portrait.width * portrait.supersample;
const innerH = portrait.height * portrait.supersample;
const canvas = Buffer.alloc(innerW * innerH * 3);

function toInner(v: number): number {
  return Math.round(v * portrait.supersample);
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

// Paint one supersampled pixel, blending over what is already there.
function paint(ix: number, iy: number, color: Rgb, alpha = 1): void {
  if (ix < 0 || iy < 0 || ix >= innerW || iy >= innerH) return;
  const at = (iy * innerW + ix) * 3;
  if (alpha >= 1) {
    canvas[at] = color[0];
    canvas[at + 1] = color[1];
    canvas[at + 2] = color[2];
    return;
  }
  canvas[at] = clampByte(canvas[at] * (1 - alpha) + color[0] * alpha);
  canvas[at + 1] = clampByte(canvas[at + 1] * (1 - alpha) + color[1] * alpha);
  canvas[at + 2] = clampByte(canvas[at + 2] * (1 - alpha) + color[2] * alpha);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixColor(a: Rgb, b: Rgb, t: number): Rgb {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

// Vertical gradient rectangle, in 1024-space coordinates.
function vgradRect(x0: number, y0: number, x1: number, y1: number, top: Rgb, bottom: Rgb): void {
  const ix0 = toInner(x0);
  const ix1 = toInner(x1);
  const iy0 = toInner(y0);
  const iy1 = toInner(y1);
  for (let y = iy0; y < iy1; y++) {
    const t = (y - iy0) / Math.max(1, iy1 - iy0 - 1);
    const c = mixColor(top, bottom, t);
    for (let x = ix0; x < ix1; x++) paint(x, y, c);
  }
}

function fillRect(x0: number, y0: number, x1: number, y1: number, color: Rgb, alpha = 1): void {
  for (let y = toInner(y0); y < toInner(y1); y++) {
    for (let x = toInner(x0); x < toInner(x1); x++) paint(x, y, color, alpha);
  }
}

function fillDisc(cx: number, cy: number, r: number, color: Rgb, alpha = 1): void {
  const icx = toInner(cx);
  const icy = toInner(cy);
  const ir = toInner(r);
  const r2 = ir * ir;
  for (let y = icy - ir; y <= icy + ir; y++) {
    for (let x = icx - ir; x <= icx + ir; x++) {
      const dx = x - icx;
      const dy = y - icy;
      if (dx * dx + dy * dy <= r2) paint(x, y, color, alpha);
    }
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, color: Rgb, alpha = 1): void {
  const icx = toInner(cx);
  const icy = toInner(cy);
  const irx = toInner(rx);
  const iry = toInner(ry);
  for (let y = icy - iry; y <= icy + iry; y++) {
    for (let x = icx - irx; x <= icx + irx; x++) {
      const dx = (x - icx) / irx;
      const dy = (y - icy) / iry;
      if (dx * dx + dy * dy <= 1) paint(x, y, color, alpha);
    }
  }
}

function edge(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  return (bx - ax) * (py - ay) - (by - ay) * (px - ax);
}

function fillTriangle(a: Pt, b: Pt, c: Pt, color: Rgb, alpha = 1): void {
  const xs = [toInner(a[0]), toInner(b[0]), toInner(c[0])];
  const ys = [toInner(a[1]), toInner(b[1]), toInner(c[1])];
  const x0 = Math.max(0, Math.min(...xs));
  const x1 = Math.min(innerW - 1, Math.max(...xs));
  const y0 = Math.max(0, Math.min(...ys));
  const y1 = Math.min(innerH - 1, Math.max(...ys));
  const d = edge(xs[0], ys[0], xs[1], ys[1], xs[2], ys[2]);
  if (d === 0) return;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const w0 = edge(xs[1], ys[1], xs[2], ys[2], x, y);
      const w1 = edge(xs[2], ys[2], xs[0], ys[0], x, y);
      const w2 = edge(xs[0], ys[0], xs[1], ys[1], x, y);
      if ((d > 0 && w0 >= 0 && w1 >= 0 && w2 >= 0) || (d < 0 && w0 <= 0 && w1 <= 0 && w2 <= 0)) {
        paint(x, y, color, alpha);
      }
    }
  }
}

// A thick line segment, drawn as a chain of discs.
function strokeSeg(x0: number, y0: number, x1: number, y1: number, width: number, color: Rgb, alpha = 1): void {
  const dx = (x1 - x0) * portrait.supersample;
  const dy = (y1 - y0) * portrait.supersample;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillDisc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width / 2, color, alpha);
  }
}

function strokePolyline(points: Pt[], width: number, color: Rgb, alpha = 1): void {
  for (let i = 0; i + 1 < points.length; i++) {
    strokeSeg(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], width, color, alpha);
  }
}

// --- Scene: sunlit window room ------------------------------------------

function paintRoom(): void {
  const p = portrait.palette;
  vgradRect(0, 0, portrait.width, portrait.height, p.wallTop, p.wallBottom);
  // Window frame and sky.
  fillRect(88, 96, 636, 556, p.frame);
  vgradRect(112, 120, 612, 532, p.skyTop, p.skyBottom);
  // Rolling green hill at the bottom of the window.
  fillEllipse(360, 580, 330, 92, p.hill);
  // Sun with rays in the window.
  fillDisc(500, 205, 44, p.sun);
  for (let k = 0; k < 8; k++) {
    const ang = (k * Math.PI) / 4;
    strokeSeg(
      500 + Math.cos(ang) * 56,
      205 + Math.sin(ang) * 56,
      500 + Math.cos(ang) * 76,
      205 + Math.sin(ang) * 76,
      7,
      p.sun,
    );
  }
  // Two soft clouds.
  const cloud: Rgb = [255, 255, 255];
  fillDisc(200, 235, 30, cloud);
  fillDisc(240, 225, 36, cloud);
  fillDisc(280, 238, 28, cloud);
  fillDisc(350, 325, 26, cloud);
  fillDisc(385, 315, 30, cloud);
  fillDisc(420, 325, 24, cloud);
  // Window crossbars.
  fillRect(350, 120, 366, 532, p.frame);
  fillRect(112, 310, 612, 326, p.frame);
  // Windowsill and wooden floor.
  fillRect(76, 556, 648, 592, p.sill);
  fillRect(76, 556, 648, 566, [232, 184, 130]);
  fillRect(0, 592, portrait.width, portrait.height, p.floor);
  for (const y of [700, 800, 900, 1000]) {
    fillRect(0, y, portrait.width, y + 5, p.floorLine, 0.55);
  }
  // A warm rug for the kitten to sit on.
  fillEllipse(512, 940, 400, 78, p.rugOuter);
  fillEllipse(512, 940, 340, 58, p.rugInner);
  // Sunbeam falling across the floor from the window.
  fillTriangle([200, 592], [420, 592], [700, portrait.height], [255, 255, 255], 0.1);
  fillTriangle([200, 592], [700, portrait.height], [380, portrait.height], [255, 255, 255], 0.1);
}

// --- Scene: potted plant and butterfly -----------------------------------

function paintPlant(): void {
  const p = portrait.palette;
  // Leaves fanning up from the pot.
  fillEllipse(790, 770, 24, 95, p.leaf);
  fillEllipse(830, 740, 24, 105, p.leafLight);
  fillEllipse(870, 745, 24, 100, p.leaf);
  fillEllipse(905, 780, 22, 85, p.leafLight);
  fillEllipse(850, 800, 30, 70, p.leaf);
  // One small pink flower on the tallest leaf.
  fillDisc(830, 688, 13, p.pink);
  fillDisc(830, 688, 5, p.sun);
  // Terracotta pot.
  fillTriangle([780, 860], [920, 860], [900, 960], p.pot);
  fillTriangle([780, 860], [900, 960], [800, 960], p.pot);
  fillRect(770, 840, 930, 868, [188, 92, 60]);
}

function paintButterfly(): void {
  const wing: Rgb = [255, 170, 80];
  fillEllipse(815, 285, 16, 22, wing);
  fillEllipse(845, 285, 16, 22, wing);
  fillDisc(830, 290, 5, [90, 60, 40]);
  strokeSeg(828, 282, 818, 268, 2, [90, 60, 40]);
  strokeSeg(832, 282, 842, 268, 2, [90, 60, 40]);
}

// --- Scene: the kitten ----------------------------------------------------

function paintTail(): void {
  const p = portrait.palette;
  strokePolyline(
    [
      [700, 880],
      [790, 930],
      [870, 905],
      [905, 830],
      [890, 760],
    ],
    48,
    p.fur,
  );
  // Darker bands across the tail.
  fillDisc(800, 928, 24, p.furDark, 0.9);
  fillDisc(878, 892, 24, p.furDark, 0.9);
  fillDisc(896, 800, 22, p.furDark, 0.9);
  // Cream tip.
  fillDisc(890, 760, 22, p.cream);
}

function paintBody(): void {
  const p = portrait.palette;
  fillEllipse(512, 800, 235, 185, p.fur);
  fillEllipse(512, 790, 135, 140, p.cream);
  // Tabby stripes on the body flanks.
  strokeSeg(300, 770, 352, 770, 14, p.furDark);
  strokeSeg(300, 820, 350, 820, 14, p.furDark);
  strokeSeg(672, 770, 724, 770, 14, p.furDark);
  strokeSeg(674, 820, 724, 820, 14, p.furDark);
  // Front paws with toe lines.
  fillEllipse(432, 938, 64, 42, p.fur);
  fillEllipse(592, 938, 64, 42, p.fur);
  strokeSeg(420, 928, 420, 954, 4, p.furDark);
  strokeSeg(444, 928, 444, 954, 4, p.furDark);
  strokeSeg(580, 928, 580, 954, 4, p.furDark);
  strokeSeg(604, 928, 604, 954, 4, p.furDark);
}

function paintHead(): void {
  const p = portrait.palette;
  // Ears first, so the head disc covers their bases.
  fillTriangle([355, 360], [415, 235], [490, 355], p.fur);
  fillTriangle([669, 360], [609, 235], [534, 355], p.fur);
  fillTriangle([385, 335], [420, 275], [455, 340], p.pink);
  fillTriangle([639, 335], [604, 275], [569, 340], p.pink);
  // Head.
  fillDisc(512, 470, 185, p.fur);
  // Soft highlight on the top-left of the head.
  fillEllipse(450, 360, 70, 40, [255, 255, 255], 0.12);
  // Forehead tabby stripes.
  strokeSeg(470, 300, 470, 350, 16, p.furDark);
  strokeSeg(512, 292, 512, 348, 16, p.furDark);
  strokeSeg(554, 300, 554, 350, 16, p.furDark);
  // Cheek stripes.
  strokeSeg(330, 470, 368, 462, 10, p.furDark);
  strokeSeg(694, 470, 656, 462, 10, p.furDark);
  strokeSeg(332, 505, 368, 500, 10, p.furDark);
  strokeSeg(692, 505, 656, 500, 10, p.furDark);
}

function paintFace(): void {
  const p = portrait.palette;
  // Big round eyes: white, green iris, black pupil, sparkle.
  for (const ex of [440, 584]) {
    fillDisc(ex, 452, 54, [255, 255, 255]);
    fillDisc(ex, 452, 34, p.iris);
    fillDisc(ex, 452, 17, [20, 20, 20]);
    fillDisc(ex - 12, 440, 9, [255, 255, 255]);
  }
  // Pink triangle nose, philtrum and mouth.
  fillTriangle([492, 532], [532, 532], [512, 558], p.pink);
  strokeSeg(512, 558, 512, 578, 5, [120, 70, 60]);
  strokePolyline(
    [
      [512, 578],
      [490, 600],
      [468, 596],
    ],
    5,
    [120, 70, 60],
  );
  strokePolyline(
    [
      [512, 578],
      [534, 600],
      [556, 596],
    ],
    5,
    [120, 70, 60],
  );
  // Blush cheeks.
  fillEllipse(392, 548, 36, 18, p.blush, 0.5);
  fillEllipse(632, 548, 36, 18, p.blush, 0.5);
  // Whiskers.
  const whisker: Rgb = [120, 90, 70];
  strokeSeg(400, 545, 300, 520, 3, whisker, 0.8);
  strokeSeg(400, 550, 300, 550, 3, whisker, 0.8);
  strokeSeg(400, 555, 305, 580, 3, whisker, 0.8);
  strokeSeg(624, 545, 724, 520, 3, whisker, 0.8);
  strokeSeg(624, 550, 724, 550, 3, whisker, 0.8);
  strokeSeg(624, 555, 719, 580, 3, whisker, 0.8);
}

function renderPortrait(): void {
  paintRoom();
  paintPlant();
  paintButterfly();
  paintTail();
  paintBody();
  paintYarnBall();
  paintHead();
  paintFace();
}

// A ball of yarn resting on the rug beside the kitten's paw, with one
// loose strand curling back toward it — the toy the kitten is pretending
// not to notice.
function paintYarnBall(): void {
  const yarn: Rgb = [235, 110, 130];
  const yarnDark: Rgb = [200, 80, 100];
  fillDisc(665, 965, 34, yarn);
  strokeSeg(638, 945, 692, 985, 5, yarnDark);
  strokeSeg(640, 985, 690, 948, 5, yarnDark);
  strokeSeg(632, 968, 698, 962, 5, yarnDark);
  strokePolyline(
    [
      [640, 985],
      [610, 995],
      [585, 980],
    ],
    4,
    yarnDark,
  );
}

// Average each 2x2 supersampled block down to one output pixel.
function downsample(): Buffer {
  const out = Buffer.alloc(portrait.width * portrait.height * 3);
  for (let y = 0; y < portrait.height; y++) {
    for (let x = 0; x < portrait.width; x++) {
      const oi = (y * portrait.width + x) * 3;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < portrait.supersample; sy++) {
        for (let sx = 0; sx < portrait.supersample; sx++) {
          const ii = ((y * portrait.supersample + sy) * innerW + x * portrait.supersample + sx) * 3;
          r += canvas[ii];
          g += canvas[ii + 1];
          b += canvas[ii + 2];
        }
      }
      const n = portrait.supersample * portrait.supersample;
      out[oi] = Math.round(r / n);
      out[oi + 1] = Math.round(g / n);
      out[oi + 2] = Math.round(b / n);
    }
  }
  return out;
}

// --- PNG encoding (hand-rolled, stdlib only) -------------------------------

const crcTable: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(rgb: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(portrait.width, 0);
  ihdr.writeUInt32BE(portrait.height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2 (truecolour RGB)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const rowBytes = portrait.width * 3;
  const raw = Buffer.alloc(portrait.height * (rowBytes + 1));
  for (let y = 0; y < portrait.height; y++) {
    raw[y * (rowBytes + 1)] = 0; // filter: none
    rgb.copy(raw, y * (rowBytes + 1) + 1, y * rowBytes, (y + 1) * rowBytes);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// The gate: the file must be a whole PNG, 1024x1024, under the byte cap.
function validate(png: Buffer): { ok: boolean; reason: string } {
  if (png.length > portrait.maxBytes) {
    return { ok: false, reason: `file is ${png.length} bytes, over the ${portrait.maxBytes} cap` };
  }
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i++) {
    if (png[i] !== sig[i]) return { ok: false, reason: "bad PNG signature" };
  }
  if (png.length < 33 || png.toString("ascii", 12, 16) !== "IHDR") {
    return { ok: false, reason: "missing IHDR chunk" };
  }
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  if (w !== portrait.width || h !== portrait.height) {
    return { ok: false, reason: `dimensions ${w}x${h}, expected 1024x1024` };
  }
  if (png[24] !== 8 || png[25] !== 2) {
    return { ok: false, reason: "expected 8-bit truecolour RGB" };
  }
  return { ok: true, reason: "valid 1024x1024 PNG" };
}

async function main(): Promise<void> {
  const outDir =
    process.env.MAKEFUN_OUTPUT_DIR ??
    process.env.OUTPUT_DIR ??
    "/output";
  renderPortrait();
  const png = encodePng(downsample());
  const check = validate(png);
  if (!check.ok) throw new Error(`Entry failed validation: ${check.reason}`);
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, portrait.fileName), png);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
