/**
 * Follows the face in the camera picture, on the phone itself: 145 KB to download, about 15 ms a frame.
 * It only guides people ("come closer", "turn left"). The decision is made on the server.
 */
import simd from "./assets/facetrack.simd.wasm?url";
import plain from "./assets/facetrack.wasm?url";
import weightsFile from "./assets/yunet.f16?url";
import { poseOf, runTracker, unpackWeights, type Face, type Point, type TrackerModule } from "@shared/face";

export interface Track {
  /** Faces of a similar size in view. */
  faces: number;
  /** The nearest face, in fractions of the camera picture. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Positive = the person's own left. */
  turn: number;
  /** Head tilt in degrees. */
  roll: number;
  /** Brightness of the face, 0 to 255. */
  light: number;
}

const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

let loading: Promise<TrackerModule> | null = null;

async function load(): Promise<TrackerModule> {
  const get = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.arrayBuffer();
  };
  const [code, weights] = await Promise.all([get(WebAssembly.validate(SIMD_PROBE) ? simd : plain), get(weightsFile)]);
  const { instance } = await WebAssembly.instantiate(code);
  const module = instance.exports as unknown as TrackerModule;
  unpackWeights(module, new Uint16Array(weights));
  return module;
}

/** Fetch the tracker ahead of time, so the camera is ready the moment someone taps "Clock in". */
export function loadFaceTracker(): Promise<TrackerModule> {
  if (!loading) loading = load().catch((e) => { loading = null; throw e; });
  return loading;
}

/** Side of the close-up, in pixels. */
const CLOSE = 224;
/** Look at the whole picture again every so many frames, to notice a second person. */
const WIDE_EVERY = 8;

interface Seen { cx: number; cy: number; size: number; angle: number }

/**
 * Finds the face in the whole picture once, then follows it up close, turned upright. From far away the
 * network draws an average, upright face, so a turned or tilted head would look straighter than it is.
 */
export class FaceFollower {
  private seen: Seen | null = null;
  private faces = 1;
  private frame = 0;
  private canvas = document.createElement("canvas");
  private ctx = this.canvas.getContext("2d", { willReadFrequently: true })!;

  constructor(private module: TrackerModule) {}

  /** Look at the current video frame. Null when no face is in view. */
  look(video: HTMLVideoElement): Track | null {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;
    this.frame++;
    if (!this.seen || this.frame % WIDE_EVERY === 0) {
      const wide = this.wide(video, vw, vh);
      if (!this.seen) this.seen = wide;
      if (!this.seen) return null;
    }
    const track = this.close(video, vw, vh);
    if (!track) this.seen = null;
    return track;
  }

  private read(w: number, h: number): Uint8ClampedArray {
    const { data } = this.ctx.getImageData(0, 0, w, h);
    new Uint8Array(this.module.memory.buffer, this.module.pixels(), data.length).set(data);
    return data;
  }

  private size(w: number, h: number) {
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private wide(video: HTMLVideoElement, vw: number, vh: number): Seen | null {
    // Longest side 224 px, both sides a multiple of 32
    const scale = 224 / Math.max(vw, vh);
    const w = Math.max(96, Math.round((vw * scale) / 32) * 32);
    const h = Math.max(96, Math.round((vh * scale) / 32) * 32);
    this.size(w, h);
    this.ctx.drawImage(video, 0, 0, w, h);
    this.read(w, h);
    const found = runTracker(this.module, w, h, 0.55);
    if (found.length === 0) return null;
    // The nearest (largest) face is the person clocking in
    const main = found.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
    this.faces = found.filter((f) => f === main || (f.score > 0.7 && f.w > main.w * 0.55)).length;
    const kx = vw / w;
    const ky = vh / h;
    return { cx: (main.x + main.w / 2) * kx, cy: (main.y + main.h / 2) * ky, size: Math.max(main.w * kx, main.h * ky), angle: 0 };
  }

  private close(video: HTMLVideoElement, vw: number, vh: number): Track | null {
    const s = this.seen!;
    const k = CLOSE / (s.size * 1.5);
    this.size(CLOSE, CLOSE);
    const { ctx } = this;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, CLOSE, CLOSE);
    ctx.translate(CLOSE / 2, CLOSE / 2);
    ctx.rotate(-s.angle);
    ctx.scale(k, k);
    ctx.translate(-s.cx, -s.cy);
    ctx.drawImage(video, 0, 0, vw, vh);
    const data = this.read(CLOSE, CLOSE);

    const f = runTracker(this.module, CLOSE, CLOSE, 0.45)
      .filter((c) => Math.hypot(c.x + c.w / 2 - CLOSE / 2, c.y + c.h / 2 - CLOSE / 2) < CLOSE * 0.3)
      .sort((a, b) => b.w - a.w)[0];
    if (!f) return null;

    const cos = Math.cos(s.angle) / k;
    const sin = Math.sin(s.angle) / k;
    const back = ([x, y]: Point): Point => {
      const u = x - CLOSE / 2;
      const v = y - CLOSE / 2;
      return [s.cx + u * cos - v * sin, s.cy + u * sin + v * cos];
    };
    const points = f.points.map(back) as Face["points"];
    const [cx, cy] = back([f.x + f.w / 2, f.y + f.h / 2]);
    const w = f.w / k;
    const h = f.h / k;
    const pose = poseOf(points);
    this.seen = { cx, cy, size: Math.max(w, h), angle: (pose.roll * Math.PI) / 180 };
    return {
      faces: this.faces,
      x: (cx - w / 2) / vw, y: (cy - h / 2) / vh, w: w / vw, h: h / vh,
      turn: pose.turn, roll: pose.roll, light: brightness(data, CLOSE, CLOSE, f),
    };
  }
}

function brightness(data: Uint8ClampedArray, w: number, h: number, f: Face): number {
  let sum = 0;
  let n = 0;
  const x0 = Math.max(0, Math.floor(f.x + f.w * 0.2));
  const x1 = Math.min(w, Math.ceil(f.x + f.w * 0.8));
  const y0 = Math.max(0, Math.floor(f.y + f.h * 0.25));
  const y1 = Math.min(h, Math.ceil(f.y + f.h * 0.85));
  for (let y = y0; y < y1; y += 3) {
    for (let x = x0; x < x1; x += 3) {
      const i = (y * w + x) * 4;
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      n++;
    }
  }
  return n ? sum / n : 128;
}

/** The current frame as a JPEG for the server, at most 960 px on its longest side. */
export function takePicture(video: HTMLVideoElement): Promise<Blob> {
  const k = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(video.videoWidth * k);
  c.height = Math.round(video.videoHeight * k);
  c.getContext("2d")!.drawImage(video, 0, 0, c.width, c.height);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("No picture"))), "image/jpeg", 0.88));
}
