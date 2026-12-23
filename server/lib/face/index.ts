/**
 * Runs the face check beside the app, in a process of its own: started when it's needed and stopped after a quiet spell.
 * It takes several hundred megabytes, which a process gives back when it ends and a thread doesn't, and memory is most of what hosting costs.
 */
import { fork, type ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { Reading } from "./types";

const here = path.dirname(fileURLToPath(import.meta.url));
const modelDir = path.resolve(process.cwd(), "server/face-models");
const IDLE_MS = Number(process.env.FACE_IDLE_MS) || 5 * 60 * 1000;
const TIMEOUT_MS = 20 * 1000;

type Job = { resolve: (r: Reading) => void; reject: (e: Error) => void; timer: NodeJS.Timeout };

let worker: ChildProcess | null = null;
let idle: NodeJS.Timeout | null = null;
let nextId = 1;
const jobs = new Map<number, Job>();

function start(): ChildProcess {
  if (worker) return worker;
  // Production runs the bundled dist/face-worker.js. In development, tsx loads the TypeScript file.
  const built = path.join(here, "face-worker.js");
  const ready = fs.existsSync(built);
  const w = fork(ready ? built : path.join(here, "worker.ts"), [modelDir], {
    serialization: "advanced", // pictures go across as they are, not as text
    execArgv: ready ? [] : ["--import", "tsx"],
    // It works on pictures and nothing else, so it isn't told the app's passwords
    env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH },
  });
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
    if (worker !== w) return;
    worker = null;
    jobs.forEach((job) => { clearTimeout(job.timer); job.reject(error); });
    jobs.clear();
  };
  w.on("error", (e) => { console.error("[face] worker crashed:", e); fail(e); });
  w.on("exit", (code, signal) => {
    if (worker === w) console.error(`[face] worker stopped by itself (${signal ?? code})`);
    fail(new Error(`Face check stopped (${signal ?? code})`));
  });
  worker = w;
  return w;
}

function rest() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    if (jobs.size > 0) return rest();
    const w = worker;
    worker = null;
    w?.kill();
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
    w.send({ id, jpeg, parts });
  });
}
