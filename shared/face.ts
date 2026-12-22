/**
 * Reading the face tracker's output. Shared by the phone (to guide people) and the server (to decide),
 * so what the screen asks for is exactly what the server measures.
 */
export type Point = [number, number];

export interface Face {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  /** The person's right eye, left eye, nose tip, right mouth corner, left mouth corner. */
  points: [Point, Point, Point, Point, Point];
}

export interface Pose {
  /** Head turn: 0 = straight on, positive = towards the person's own left. A flat photo stays near 0 however it's tilted. */
  turn: number;
  /** Head tilt in degrees. */
  roll: number;
  /** Where the nose sits between the eyes (0) and the mouth (1). */
  pitch: number;
}

/** The compiled tracker (server/face-models/src/facetrack.c). */
export interface TrackerModule {
  memory: WebAssembly.Memory;
  weights: () => number;
  pixels: () => number;
  run: (w: number, h: number) => number;
}

/** The weights ship as 16-bit floats to halve the download. */
export function unpackWeights(module: TrackerModule, packed: Uint16Array): void {
  const out = new Float32Array(module.memory.buffer, module.weights(), packed.length);
  for (let i = 0; i < packed.length; i++) {
    const h = packed[i];
    const s = h >> 15 ? -1 : 1;
    const e = (h >> 10) & 31;
    const f = h & 1023;
    out[i] = e === 0 ? s * f * 2 ** -24 : s * (1 + f / 1024) * 2 ** (e - 15);
  }
}

const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));

export function overlap(a: Face, b: Face): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a.w * a.h + b.w * b.h - w * h);
}

/** Run the tracker on the w x h pixels already placed in its memory. Faces come back best first, in those pixels. */
export function runTracker(module: TrackerModule, w: number, h: number, minScore: number): Face[] {
  const ptr = module.run(w, h);
  const cells = [8, 16, 32].map((s) => (h / s) * (w / s));
  const total = cells[0] + cells[1] + cells[2];
  const out = new Float32Array(module.memory.buffer, ptr, total * 16);
  const found: Face[] = [];
  let base = 0;
  for (let level = 0; level < 3; level++) {
    const stride = 8 << level;
    const cols = w / stride;
    for (let i = 0; i < cells[level]; i++) {
      const score = Math.sqrt(sigmoid(out[base + i]) * sigmoid(out[total * 5 + base + i]));
      if (score < minScore) continue;
      const c = i % cols;
      const r = (i - c) / cols;
      const b = total + (base + i) * 4;
      const k = total * 6 + (base + i) * 10;
      const bw = Math.exp(out[b + 2]) * stride;
      const bh = Math.exp(out[b + 3]) * stride;
      const points = [0, 1, 2, 3, 4].map((n) => [(c + out[k + n * 2]) * stride, (r + out[k + n * 2 + 1]) * stride] as Point);
      found.push({ x: (c + out[b]) * stride - bw / 2, y: (r + out[b + 1]) * stride - bh / 2, w: bw, h: bh, score, points: points as Face["points"] });
    }
    base += cells[level];
  }
  found.sort((a, b) => b.score - a.score);
  const kept: Face[] = [];
  for (const f of found) if (!kept.some((k) => overlap(k, f) > 0.3)) kept.push(f);
  return kept;
}

export function poseOf(points: Face["points"]): Pose {
  const [re, le, nose, rm, lm] = points;
  const ex = (re[0] + le[0]) / 2;
  const ey = (re[1] + le[1]) / 2;
  const ux = le[0] - re[0];
  const uy = le[1] - re[1];
  const eye = Math.hypot(ux, uy) || 1;
  const cos = ux / eye;
  const sin = uy / eye;
  const along = (nose[0] - ex) * cos + (nose[1] - ey) * sin;
  const down = -(nose[0] - ex) * sin + (nose[1] - ey) * cos;
  const mouth = -((rm[0] + lm[0]) / 2 - ex) * sin + ((rm[1] + lm[1]) / 2 - ey) * cos;
  return { turn: along / eye, roll: (Math.atan2(uy, ux) * 180) / Math.PI, pitch: mouth > 0 ? down / mouth : 0 };
}

/** Cosine similarity of two unit vectors. */
export function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
