import type { Pose } from "../../../shared/face";

/** Everything measured in one picture. Only numbers: the picture itself is dropped as soon as it has been read. */
export interface Reading {
  width: number;
  height: number;
  /** How many people are in view (background faces ignored). */
  faces: number;
  face?: { x: number; y: number; w: number; h: number; score: number };
  pose?: Pose;
  light?: number;
  sharp?: number;
  /** 0 = a picture or a screen, 1 = a person. */
  real?: number;
  realParts?: [number, number];
  /** 128 numbers describing the face. */
  vector?: number[];
  /** The same for four overlapping parts of the face on their own (PARTS in engine.ts). Only read when looking straight. */
  parts?: number[][];
}

export type Step = "front" | "left" | "right";
export type Purpose = "clock-in" | "set-up";

/** Stored in users.face_embedding. Numbers only, no picture. */
export interface FaceTemplate {
  v: 2;
  front: number[];
  left: number[];
  right: number[];
  parts: number[][];
  createdAt: string;
}
