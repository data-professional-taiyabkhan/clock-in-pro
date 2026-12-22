/** Starts the face-check worker when it's needed, and stops it after a quiet spell to give the memory back. */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Worker } from "worker_threads";
import type { Reading } from "./types";

const here = path.dirname(fileURLToPath(import.meta.url));
const modelDir = path.resolve(process.cwd(), "server/face-models");
const IDLE_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 20 * 1000;

type Job = { resolve: (r: Reading) => void; reject: (e: Error) => void; timer: NodeJS.Timeout };

let worker: Worker | null = null;
let idle: NodeJS.Timeout | null = null;
let nextId = 1;
const jobs = new Map<number, Job>();

function start(): Worker {
  if (worker) return worker;
  // Production runs the bundled dist/face-worker.js. In development, tsx loads the TypeScript file.
  const built = path.join(here, "face-worker.js");
  const source = JSON.stringify(new URL("./worker.ts", import.meta.url).href);
  const w = fs.existsSync(built)
    ? new Worker(built, { workerData: { modelDir } })
    : new Worker(`import("tsx/esm/api").then((tsx) => { tsx.register(); return import(${source}); })`, { eval: true, workerData: { modelDir } });
  const startedAt = Date.now();
  w.on("message", (msg: { ready?: boolean; id?: number; reading?: Reading; error?: string }) => {
    if (msg.ready) {
      console.log(`[face] worker ready in ${Date.now() - startedAt} ms`);
      return;
    }
    const job = jobs.get(msg.id!);
    if (!job) return;
    jobs.delete(msg.id!);
    clearTimeout(job.timer);
    if (msg.reading) job.resolve(msg.reading);
    else job.reject(new Error(msg.error || "Face check failed"));
  });
  const fail = (error: Error) => {
    if (worker === w) worker = null;
    jobs.forEach((job) => { clearTimeout(job.timer); job.reject(error); });
    jobs.clear();
  };
  w.on("error", (e) => { console.error("[face] worker crashed:", e); fail(e); });
  w.on("exit", (code) => { if (worker === w) fail(new Error(`Face check stopped (${code})`)); });
  w.unref();
  worker = w;
  return w;
}

function rest() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    if (jobs.size > 0) return rest();
    const w = worker;
    worker = null;
    w?.terminate();
    if (w) console.log("[face] worker stopped after a quiet spell");
  }, IDLE_MS);
  idle.unref();
}

/** Load the models ahead of the first picture (about a second). Safe to call often. */
export function warmUpFaceCheck(): void {
  try {
    start();
    rest();
  } catch (error) {
    console.error("[face] could not start the worker:", error);
  }
}

/** Measure one picture. `parts` also measures the face in four parts, to notice when something covers it. */
export function readFace(jpeg: Uint8Array, parts: boolean): Promise<Reading> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const w = start();
    rest();
    const timer = setTimeout(() => { jobs.delete(id); reject(new Error("Face check timed out")); }, TIMEOUT_MS);
    jobs.set(id, { resolve, reject, timer });
    w.postMessage({ id, jpeg, parts });
  });
}
