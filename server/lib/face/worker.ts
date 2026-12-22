/** Worker thread: one face check at a time, off the main thread so the rest of the site never waits for it. */
import { parentPort, workerData } from "worker_threads";
import { poseOf } from "../../../shared/face";
import { PARTS, alignFace, decodeJpeg, embed, findFaces, lightAndSharpness, loadEngine, partOf, realness } from "./engine";
import type { Reading } from "./types";

const ready = loadEngine(workerData.modelDir as string);

async function read(jpeg: Uint8Array, withParts: boolean): Promise<Reading> {
  await ready;
  const img = decodeJpeg(jpeg);
  const faces = findFaces(img);
  if (faces.length === 0) return { width: img.width, height: img.height, faces: 0 };
  const main = faces[0];
  const others = faces.slice(1).filter((f) => f.score > 0.7 && f.w > main.w * 0.55).length;
  const aligned = alignFace(img, main.points);
  const vector = await embed(aligned);
  const real = await realness(img, main);
  const parts: number[][] = [];
  if (withParts) for (const part of PARTS) parts.push(await embed(partOf(aligned, part)));
  return {
    width: img.width,
    height: img.height,
    faces: 1 + others,
    face: { x: main.x, y: main.y, w: main.w, h: main.h, score: main.score },
    pose: poseOf(main.points),
    ...lightAndSharpness(aligned),
    real: real.score,
    realParts: [real.a, real.b],
    vector,
    ...(withParts ? { parts } : {}),
  };
}

let queue: Promise<unknown> = Promise.resolve();
parentPort!.on("message", (msg: { id: number; jpeg: Uint8Array; parts: boolean }) => {
  queue = queue.then(async () => {
    try {
      parentPort!.postMessage({ id: msg.id, reading: await read(msg.jpeg, msg.parts) });
    } catch (error) {
      parentPort!.postMessage({ id: msg.id, error: error instanceof Error ? error.message : String(error) });
    }
  });
});
ready.then(() => parentPort!.postMessage({ ready: true })).catch((e) => { throw e; });
