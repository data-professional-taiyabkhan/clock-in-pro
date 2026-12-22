/**
 * The face check itself. Runs on our own server, in a worker thread (see worker.ts).
 *
 *   YuNet        finds the face and five points on it            MIT        (opencv_zoo)
 *   SFace        turns an aligned face into 128 numbers          Apache-2.0 (opencv_zoo)
 *   MiniFASNet   scores whether it is a real face or a picture   Apache-2.0 (minivision-ai)
 *
 * Pictures are decoded, measured and dropped. Nothing in this file writes to disk.
 */
import fs from "fs";
import path from "path";
import jpeg from "jpeg-js";
import * as ort from "onnxruntime-web";
import { runTracker, unpackWeights, type Face, type Point, type TrackerModule } from "../../../shared/face";

export interface Picture {
  width: number;
  height: number;
  /** RGBA, 8 bit */
  data: Uint8Array;
}

/** The tracker reads at most 256 pixels a side. */
const MAX_SIDE = 256;

let tracker: TrackerModule;
let sface: ort.InferenceSession;
let spoofA: ort.InferenceSession;
let spoofB: ort.InferenceSession;

export async function loadEngine(modelDir: string): Promise<void> {
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = "error";
  const file = (name: string) => fs.readFileSync(path.join(modelDir, name));

  const wasm = await WebAssembly.instantiate(file("facetrack.simd.wasm"));
  tracker = (wasm as unknown as { instance: { exports: TrackerModule } }).instance.exports;
  const raw = file("yunet.f16");
  const packed = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  unpackWeights(tracker, packed);

  const options: ort.InferenceSession.SessionOptions = { logSeverityLevel: 3, enableCpuMemArena: false };
  sface = await ort.InferenceSession.create(new Uint8Array(file("sface.onnx")), options);
  spoofA = await ort.InferenceSession.create(new Uint8Array(file("fas_v2_2.7.onnx")), options);
  spoofB = await ort.InferenceSession.create(new Uint8Array(file("fas_v1se_4.0.onnx")), options);
}

export function decodeJpeg(bytes: Uint8Array): Picture {
  const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 8, maxMemoryUsageInMB: 256 });
  return { width: img.width, height: img.height, data: img.data as Uint8Array };
}

/** Bilinear sample of a rectangle of the picture into a w x h RGBA buffer. Outside the picture is black. */
function resample(img: Picture, sx: number, sy: number, sw: number, sh: number, w: number, h: number, out: Uint8Array) {
  const { data, width, height } = img;
  const kx = sw / w;
  const ky = sh / h;
  // Average a few source pixels when shrinking, so small faces keep their detail.
  const nx = Math.max(1, Math.min(4, Math.round(kx)));
  const ny = Math.max(1, Math.min(4, Math.round(ky)));
  const n = nx * ny;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const px = sx + (x + (i + 0.5) / nx) * kx - 0.5;
          const py = sy + (y + (j + 0.5) / ny) * ky - 0.5;
          const x0 = Math.floor(px), y0 = Math.floor(py);
          const fx = px - x0, fy = py - y0;
          for (let dy = 0; dy < 2; dy++) {
            const yy = y0 + dy;
            if (yy < 0 || yy >= height) continue;
            const wy = dy ? fy : 1 - fy;
            for (let dx = 0; dx < 2; dx++) {
              const xx = x0 + dx;
              if (xx < 0 || xx >= width) continue;
              const k = (dx ? fx : 1 - fx) * wy;
              const q = (yy * width + xx) * 4;
              r += data[q] * k; g += data[q + 1] * k; b += data[q + 2] * k;
            }
          }
        }
      }
      const o = (y * w + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
}

/** Look for faces in the whole picture. Results are in picture coordinates. */
function detect(img: Picture, minScore: number): Face[] {
  const scale = Math.min(MAX_SIDE / img.width, MAX_SIDE / img.height);
  const w = Math.max(32, Math.min(MAX_SIDE, Math.ceil((img.width * scale) / 32) * 32));
  const h = Math.max(32, Math.min(MAX_SIDE, Math.ceil((img.height * scale) / 32) * 32));
  resample(img, 0, 0, w / scale, h / scale, w, h, new Uint8Array(tracker.memory.buffer, tracker.pixels(), w * h * 4));
  return runTracker(tracker, w, h, minScore).map((f) => ({
    x: f.x / scale, y: f.y / scale, w: f.w / scale, h: f.h / scale, score: f.score,
    points: f.points.map(([x, y]) => [x / scale, y / scale] as Point) as Face["points"],
  }));
}

/** Look again at a square around one face, turned by `angle` so a tilted head comes out upright. */
function closeUp(img: Picture, cx: number, cy: number, side: number, angle: number): Face["points"] | null {
  const S = MAX_SIDE;
  const out = new Uint8Array(tracker.memory.buffer, tracker.pixels(), S * S * 4);
  const { data, width, height } = img;
  const k = side / S;
  const cos = Math.cos(angle) * k;
  const sin = Math.sin(angle) * k;
  const n = Math.max(1, Math.min(4, Math.round(k)));
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const u = x + (i + 0.5) / n - S / 2, v = y + (j + 0.5) / n - S / 2;
        const px = cx + u * cos - v * sin - 0.5, py = cy + u * sin + v * cos - 0.5;
        const x0 = Math.floor(px), y0 = Math.floor(py);
        if (x0 < 0 || y0 < 0 || x0 >= width - 1 || y0 >= height - 1) continue;
        const fx = px - x0, fy = py - y0, q = (y0 * width + x0) * 4, q2 = q + width * 4;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        r += data[q] * w00 + data[q + 4] * w10 + data[q2] * w01 + data[q2 + 4] * w11;
        g += data[q + 1] * w00 + data[q + 5] * w10 + data[q2 + 1] * w01 + data[q2 + 5] * w11;
        b += data[q + 2] * w00 + data[q + 6] * w10 + data[q2 + 2] * w01 + data[q2 + 6] * w11;
      }
      const o = (y * S + x) * 4, nn = n * n;
      out[o] = r / nn; out[o + 1] = g / nn; out[o + 2] = b / nn; out[o + 3] = 255;
    }
  }
  const middle = runTracker(tracker, S, S, 0.35)
    .filter((f) => Math.hypot(f.x + f.w / 2 - S / 2, f.y + f.h / 2 - S / 2) < S * 0.25)
    .sort((a, b) => b.w - a.w)[0];
  if (!middle) return null;
  return middle.points.map(([x, y]) => {
    const u = x - S / 2, v = y - S / 2;
    return [cx + u * cos - v * sin, cy + u * sin + v * cos] as Point;
  }) as Face["points"];
}

/**
 * Every face in the picture, largest first. The largest is measured again up close: from far away the network
 * draws an average, upright face, so a tilted or turned head would be read as straight.
 */
export function findFaces(img: Picture, minScore = 0.6): Face[] {
  const faces = detect(img, minScore).sort((a, b) => b.w * b.h - a.w * a.h);
  if (faces.length === 0) return faces;
  const f = faces[0];
  const size = Math.max(f.w, f.h);
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
  let points = closeUp(img, cx, cy, size * 1.4, 0) ?? f.points;
  const tilt = Math.atan2(points[1][1] - points[0][1], points[1][0] - points[0][0]);
  const again = [1.4, 1.65].map((k) => closeUp(img, cx, cy, size * k, tilt)).filter((p): p is Face["points"] => !!p);
  if (again.length > 0) {
    points = again[0].map((_, i) => [0, 1].map((axis) => again.reduce((sum, p) => sum + p[i][axis], 0) / again.length)) as Face["points"];
  }
  faces[0] = { ...f, points };
  return faces;
}

/** Where the five points sit in the 112 x 112 face that SFace expects. */
const TEMPLATE: Point[] = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];

/** Least-squares rotation + scale + shift from the template to the picture, then sample. Returns RGB planes, 0..255. */
export function alignFace(img: Picture, points: Face["points"]): Float32Array {
  let mx = 0, my = 0, tx = 0, ty = 0;
  for (let i = 0; i < 5; i++) { mx += points[i][0] / 5; my += points[i][1] / 5; tx += TEMPLATE[i][0] / 5; ty += TEMPLATE[i][1] / 5; }
  let a = 0, b = 0, n = 0;
  for (let i = 0; i < 5; i++) {
    const px = TEMPLATE[i][0] - tx, py = TEMPLATE[i][1] - ty, qx = points[i][0] - mx, qy = points[i][1] - my;
    a += px * qx + py * qy; b += px * qy - py * qx; n += px * px + py * py;
  }
  a /= n; b /= n;
  const { data, width, height } = img;
  const S = 112;
  const out = new Float32Array(3 * S * S);
  // When the face is larger than 112 px, average a grid of samples so detail isn't aliased.
  const k = Math.max(1, Math.min(4, Math.round(Math.hypot(a, b))));
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let r = 0, g = 0, bl = 0;
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
        const u = x + (i + 0.5) / k - 0.5 - tx, v = y + (j + 0.5) / k - 0.5 - ty;
        const px = a * u - b * v + mx, py = b * u + a * v + my;
        const x0 = Math.floor(px), y0 = Math.floor(py);
        if (x0 < 0 || y0 < 0 || x0 >= width - 1 || y0 >= height - 1) continue;
        const fx = px - x0, fy = py - y0, q = (y0 * width + x0) * 4, q2 = q + width * 4;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        r += data[q] * w00 + data[q + 4] * w10 + data[q2] * w01 + data[q2 + 4] * w11;
        g += data[q + 1] * w00 + data[q + 5] * w10 + data[q2 + 1] * w01 + data[q2 + 5] * w11;
        bl += data[q + 2] * w00 + data[q + 6] * w10 + data[q2 + 2] * w01 + data[q2 + 6] * w11;
      }
      const o = y * S + x, kk = k * k;
      out[o] = r / kk; out[S * S + o] = g / kk; out[2 * S * S + o] = bl / kk;
    }
  }
  return out;
}

const unit = (v: Float32Array | number[]) => {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  s = Math.sqrt(s) || 1;
  return Array.from(v, (x) => x / s);
};

/** 128 numbers of length 1 for an aligned face. Compare two with a dot product: 1 = identical, about 0 = strangers. */
export async function embed(aligned: Float32Array): Promise<number[]> {
  const result = await sface.run({ [sface.inputNames[0]]: new ort.Tensor("float32", aligned, [1, 3, 112, 112]) });
  return unit(result[sface.outputNames[0]].data as Float32Array);
}

/** How real the face looks to two small networks, 0 (a picture or a screen) to 1 (a person). */
export async function realness(img: Picture, f: Face): Promise<{ score: number; a: number; b: number }> {
  const run = async (net: ort.InferenceSession, scale: number) => {
    const s = Math.min((img.height - 1) / f.h, (img.width - 1) / f.w, scale);
    const w = f.w * s, h = f.h * s;
    let x = f.x + f.w / 2 - w / 2, y = f.y + f.h / 2 - h / 2;
    x = Math.max(0, Math.min(img.width - 1 - w, x));
    y = Math.max(0, Math.min(img.height - 1 - h, y));
    const N = 80, px = new Uint8Array(N * N * 4);
    resample(img, x, y, w, h, N, N, px);
    const t = new Float32Array(3 * N * N);
    for (let i = 0; i < N * N; i++) { t[i] = px[i * 4 + 2]; t[N * N + i] = px[i * 4 + 1]; t[2 * N * N + i] = px[i * 4]; }
    const r = await net.run({ input: new ort.Tensor("float32", t, [1, 3, N, N]) });
    return Array.from(r.prob.data as Float32Array);
  };
  const a = await run(spoofA, 2.7);
  const b = await run(spoofB, 4.0);
  return { score: (a[1] + b[1]) / 2, a: a[1], b: b[1] };
}

/** Average brightness (0 to 255) and sharpness of an aligned face. Low sharpness means motion blur or a dirty lens. */
export function lightAndSharpness(aligned: Float32Array): { light: number; sharp: number } {
  const S = 112, n = S * S;
  const grey = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) { grey[i] = 0.299 * aligned[i] + 0.587 * aligned[n + i] + 0.114 * aligned[2 * n + i]; sum += grey[i]; }
  let m = 0, m2 = 0, k = 0;
  for (let y = 20; y < 104; y++) for (let x = 18; x < 94; x++) {
    const i = y * S + x;
    const l = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - S] - grey[i + S];
    m += l; m2 += l * l; k++;
  }
  return { light: sum / n, sharp: m2 / k - (m / k) ** 2 };
}

/** The face is also compared in four parts, so a hand, arm or mask over one of them shows. */
export const PARTS = ["top", "bottom", "left", "right"] as const;
export type Part = (typeof PARTS)[number];

/** A copy of an aligned face with everything but one part greyed out. */
export function partOf(aligned: Float32Array, keep: Part): Float32Array {
  const S = 112;
  const out = new Float32Array(aligned);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const kept = keep === "top" ? y < 66 : keep === "bottom" ? y >= 66 : keep === "left" ? x < 56 : x >= 56;
      if (!kept) for (let c = 0; c < 3; c++) out[(c * S + y) * S + x] = 127;
    }
  }
  return out;
}
