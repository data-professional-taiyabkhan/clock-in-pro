/**
 * The rules of the face check.
 *
 * Clock-in: look straight, then turn your head to a side we pick at random.
 *   - both pictures must be the person who set the account up,
 *   - the head must really have turned between the two (a printed photo or a photo on a phone stays the same however it is tilted),
 *   - it must look like a person, not a picture or a screen,
 *   - nothing may cover the face.
 * Set-up: look straight, then turn to both sides. A face can only be on one account per workplace.
 * We keep numbers, never the pictures.
 */
import crypto from "crypto";
import { dot } from "../../../shared/face";
import type { FaceTemplate, Purpose, Reading, Step } from "./types";

/** Scores are cosine similarities: 1 = identical, about 0 = strangers. */
export const LIMITS = {
  front: 0.45,
  side: 0.35,
  /** The person who looked straight is the person who turned. */
  together: 0.35,
  /** Each part of the face has to match on its own, and about as well as the others, so a hand, arm or mask over one of them shows. */
  part: 0.45,
  gap: 0.25,
  /** Two accounts at one workplace can't share a face. */
  taken: 0.55,
  /** Two networks score each picture. Their average has to reach this... */
  real: 0.35,
  /** ...and neither may be sure it's a picture. One of them is easily fooled by a phone held a little further away. */
  realEach: 0.15,
  /** People rarely look dead straight at a camera: a relaxed face reads up to 0.25. */
  straight: 0.28,
  /**
   * How far the head turns from where it was in the straight picture. One photo tilted every way in front of a real camera
   * moved by 0.14, and by 0.31 at the worst angles we could simulate.
   */
  turned: 0.34,
  /** And it has to end up looking to that side. */
  sideways: 0.2,
  turnedTooFar: 0.9,
  roll: 40,
  minFaceShare: 0.2,
  minFacePx: 96,
  dark: 45,
  bright: 222,
  sharp: 18,
};

export type Problem =
  | "no_face" | "many_faces" | "too_far" | "dark" | "bright" | "blurry" | "covered" | "picture"
  | "not_straight" | "not_turned" | "too_turned" | "no_match" | "changed" | "taken" | "expired";

export const MESSAGES: Record<Problem, string> = {
  no_face: "We can't see your face. Hold the phone at eye level.",
  many_faces: "One person at a time, please.",
  too_far: "Move a little closer.",
  dark: "It's too dark here. Face a window or a light.",
  bright: "The light behind you is too strong. Turn around and try again.",
  blurry: "That came out blurry. Hold still, and give the lens a wipe.",
  covered: "We can't see your whole face. Uncover it, keep your chin level and try again.",
  picture: "That looks like a photo or a screen. It has to be you, in person.",
  not_straight: "Look straight at the camera.",
  not_turned: "Turn your head a little further.",
  too_turned: "Not quite that far. Keep both eyes in view.",
  no_match: "That doesn't match the face on this account.",
  changed: "Those pictures didn't match each other. Let's take them again.",
  taken: "This face is already set up for someone else at your workplace. Ask your manager to sort it out.",
  expired: "That took too long. Let's start again.",
};

const isVector = (v: unknown): v is number[] => Array.isArray(v) && v.length === 128 && v.every((n) => typeof n === "number" && Number.isFinite(n));
const compact = (v: number[]) => v.map((n) => Math.round(n * 1e5) / 1e5);

export function isFaceTemplate(value: unknown): value is FaceTemplate {
  const t = value as FaceTemplate | null;
  return !!t && typeof t === "object" && t.v === 2 && [t.front, t.left, t.right].every(isVector) && Array.isArray(t.parts) && t.parts.length === 4 && t.parts.every(isVector);
}

/** Anything wrong with this picture, before comparing it with anyone? A turned picture is measured against the straight one before it. */
export function checkPicture(step: Step, r: Reading, front?: Reading): Problem | null {
  if (!r.faces || !r.face || !r.pose) return "no_face";
  if (r.faces > 1) return "many_faces";
  // A face gets narrower as it turns but stays as tall
  const size = Math.max(r.face.w, r.face.h * 0.77);
  if (size < LIMITS.minFacePx || size / Math.min(r.width, r.height) < LIMITS.minFaceShare) return "too_far";
  if ((r.light ?? 128) < LIMITS.dark) return "dark";
  if ((r.light ?? 128) > LIMITS.bright) return "bright";
  if ((r.sharp ?? 999) < LIMITS.sharp) return "blurry";
  if ((r.real ?? 0) < LIMITS.real || Math.min(...(r.realParts ?? [0])) < LIMITS.realEach) return "picture";
  const { turn, roll } = r.pose;
  if (step === "front") return Math.abs(turn) > LIMITS.straight || Math.abs(roll) > LIMITS.roll ? "not_straight" : null;
  if (Math.abs(turn) > LIMITS.turnedTooFar) return "too_turned";
  const way = step === "left" ? 1 : -1;
  const moved = (turn - (front?.pose?.turn ?? 0)) * way;
  return moved < LIMITS.turned || turn * way < LIMITS.sideways ? "not_turned" : null;
}

export interface Scores { front: number; side: number; together: number; parts: number[]; real: number }

/** Compare a finished clock-in with the stored template. */
export function compare(t: FaceTemplate, front: Reading, turned: Reading, side: "left" | "right"): { problem: Problem | null; scores: Scores } {
  const scores: Scores = {
    front: dot(front.vector!, t.front),
    side: dot(turned.vector!, t[side]),
    together: dot(front.vector!, turned.vector!),
    parts: front.parts!.map((p, i) => dot(p, t.parts[i])),
    real: Math.min(front.real!, turned.real!),
  };
  return { problem: judge(scores), scores };
}

/** Some of the face is clearly them and some of it clearly isn't: something is in the way. */
function partsCovered(parts: number[]): boolean {
  const best = Math.max(...parts);
  const worst = Math.min(...parts);
  return best >= LIMITS.part && (worst < LIMITS.part || best - worst > LIMITS.gap);
}

function judge(s: Scores): Problem | null {
  if (partsCovered(s.parts)) return "covered";
  if (s.front < LIMITS.front || s.side < LIMITS.side || s.together < LIMITS.together || Math.min(...s.parts) < LIMITS.part) return "no_match";
  return null;
}

/** The front picture alone, checked while the person is still turning their head, so a covered face shows up straight away. */
export function frontCovered(t: FaceTemplate, front: Reading): boolean {
  return partsCovered(front.parts!.map((p, i) => dot(p, t.parts[i])));
}

export function buildTemplate(front: Reading, left: Reading, right: Reading): FaceTemplate | null {
  if (Math.min(dot(front.vector!, left.vector!), dot(front.vector!, right.vector!)) < LIMITS.together) return null;
  return {
    v: 2,
    front: compact(front.vector!),
    left: compact(left.vector!),
    right: compact(right.vector!),
    parts: front.parts!.map(compact),
    createdAt: new Date().toISOString(),
  };
}

/** Is this face already on one of these other accounts? */
export const alreadyTaken = (t: FaceTemplate, others: unknown[]) => others.some((o) => isFaceTemplate(o) && dot(t.front, o.front) >= LIMITS.taken);

// ── One-time sessions ───────────────────────────────────────────────

const SESSION_MS = 2 * 60 * 1000;
const MAX_PICTURES = 24;

export interface FaceSession {
  id: string;
  userId: number;
  purpose: Purpose;
  steps: Step[];
  at: number;
  pictures: number;
  expiresAt: number;
  readings: Partial<Record<Step, Reading>>;
  /** Pictures of one session are read in order, even when the next one arrives early. */
  queue: Promise<unknown>;
  site?: { id: number; name: string } | null;
  fix?: { latitude: number; longitude: number };
}

const sessions = new Map<string, FaceSession>();

export function openSession(userId: number, purpose: Purpose, extra: Pick<FaceSession, "site" | "fix"> = {}): FaceSession {
  const now = Date.now();
  sessions.forEach((s, id) => { if (s.expiresAt < now || s.userId === userId) sessions.delete(id); });
  const first: Step = crypto.randomInt(2) === 0 ? "left" : "right";
  const steps: Step[] = purpose === "clock-in" ? ["front", first] : ["front", first, first === "left" ? "right" : "left"];
  const session: FaceSession = {
    id: crypto.randomBytes(18).toString("base64url"),
    userId, purpose, steps, at: 0, pictures: 0, expiresAt: now + SESSION_MS, readings: {}, queue: Promise.resolve(), ...extra,
  };
  sessions.set(session.id, session);
  return session;
}

export function getSession(id: string, userId: number): FaceSession | null {
  const s = sessions.get(id);
  if (!s || s.userId !== userId) return null;
  if (s.expiresAt < Date.now() || s.pictures >= MAX_PICTURES) { sessions.delete(id); return null; }
  return s;
}

export const closeSession = (id: string) => { sessions.delete(id); };
