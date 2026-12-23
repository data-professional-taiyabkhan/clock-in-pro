import express, { type Express, type Request, type Response } from "express";
import { requireAuth } from "../auth";
import { storage } from "../storage";
import { AuditLogger } from "../lib/audit-logger";
import { createAuthRateLimitMiddleware, recordAuthFailure } from "../lib/rate-limiter";
import { todayKeyForOrg } from "../lib/time";
import { currentBreak } from "@shared/attendance";
import { backFromBreak, checkSite, getOpenClockIn } from "../lib/clock-in";
import { readFace, warmUpFaceCheck } from "../lib/face";
import {
  MESSAGES, alreadyTaken, buildTemplate, checkPicture, closeSession, compare, frontCovered, getSession, isFaceTemplate, openSession,
  type FaceSession, type Problem, type Scores,
} from "../lib/face/check";
import type { Step } from "../lib/face/types";

const round = (n: number) => Math.round(n * 1000) / 1000;

async function hasFaceConsent(req: Request): Promise<boolean> {
  const orgId = req.user!.organizationId;
  if (!orgId) return true;
  const consents = await storage.getUserConsents(req.user!.id, orgId);
  return consents.some((c) => c.consentType === "face_biometric" && c.consentGiven && !c.revokedAt);
}

export function registerFaceRoutes(app: Express) {
  /** Step 0: may this person start, and which way should they turn? */
  app.post("/api/face/start", requireAuth, createAuthRateLimitMiddleware("faceVerification"), async (req: Request, res: Response) => {
    try {
      const user = req.user!;
      const purpose = req.body?.purpose === "set-up" ? "set-up" : "clock-in";
      const stop = (status: number, code: string, message: string) => res.status(status).json({ code, message, canUsePin: !!user.pinEnabled });

      const org = user.organizationId ? await storage.getOrganization(user.organizationId) : undefined;
      if (org && !org.faceCheck) return stop(403, "off", "Your workplace doesn't use the face check. Clock in with a PIN.");
      if (!(await hasFaceConsent(req))) return stop(403, "needs_consent", "Say yes to the face check first.");
      warmUpFaceCheck();

      if (purpose === "set-up") {
        const s = openSession(user.id, purpose);
        return res.json({ id: s.id, steps: s.steps });
      }

      if (!isFaceTemplate(user.faceEmbedding)) return stop(400, "needs_setup", "Set up your face first. It takes about 20 seconds.");
      const open = await getOpenClockIn(user.id);
      if (open && !currentBreak(open)) return stop(409, "already_in", "You're already clocked in.");
      const site = await checkSite(user.id, req.body?.location);
      if (!site.ok) {
        await AuditLogger.logFaceVerification(user.id, user.organizationId!, false, {
          deviceInfo: AuditLogger.extractDeviceInfo(req),
          locationLatitude: site.fix?.latitude,
          locationLongitude: site.fix?.longitude,
          failureReason: site.reason,
          metadata: { action: "in", metresAway: site.metresAway, accuracy: site.fix?.accuracy },
        });
        return stop(site.status, site.code, site.message);
      }
      const s = openSession(user.id, purpose, { site: site.site, fix: site.fix });
      res.json({ id: s.id, steps: s.steps });
    } catch (error) {
      console.error("Face check start failed:", error);
      res.status(500).json({ code: "error", message: "The face check couldn't start. Try again, or use your PIN." });
    }
  });

  /** One picture per step, sent as a plain JPEG. Read, judged and dropped: it is never written to disk or the database. */
  app.post(
    "/api/face/picture/:id/:step",
    requireAuth,
    createAuthRateLimitMiddleware("faceVerification"),
    express.raw({ type: "image/jpeg", limit: "3mb" }),
    async (req: Request, res: Response) => {
      const user = req.user!;
      const session = getSession(req.params.id, user.id);
      const step = req.params.step as Step;
      if (!session || !session.steps.includes(step)) return res.json({ ok: false, problem: "expired", message: MESSAGES.expired, restart: true });
      if (!Buffer.isBuffer(req.body) || req.body.length < 1000) return res.status(400).json({ ok: false, problem: "no_face", message: MESSAGES.no_face });
      session.pictures++;

      const run = session.queue.then(() => handlePicture(req, session, step));
      session.queue = run.catch(() => undefined);
      try {
        res.json(await run);
      } catch (error) {
        console.error("Face check failed:", error);
        res.status(500).json({ ok: false, problem: "error", message: "The face check had a problem. Try again, or use your PIN.", restart: true });
      }
    },
  );
}

type Reply =
  | { ok: true; next?: Step; done?: boolean; attendance?: unknown; back?: boolean }
  | { ok: false; problem: Problem; message: string; restart?: boolean; canUsePin?: boolean };

async function handlePicture(req: Request, session: FaceSession, step: Step): Promise<Reply> {
  const user = req.user!;
  const no = (problem: Problem, restart = false): Reply => ({ ok: false, problem, message: MESSAGES[problem], restart, canUsePin: !!user.pinEnabled });
  // The picture before this one didn't pass, so this one no longer counts.
  if (session.steps[session.at] !== step) return no("expired", true);

  const reading = await readFace(req.body as Buffer, step === "front");
  const problem = checkPicture(step, reading, session.readings.front);
  if (process.env.NODE_ENV !== "production") {
    const { vector, parts, ...rest } = reading;
    console.log(`[face] ${session.purpose}/${step}`, problem ?? "ok", JSON.stringify(rest));
  } else if (problem) console.log(`[face] ${session.purpose}/${step}: ${problem}`); // which tip people keep needing, and nothing about whose face

  if (problem === "picture") {
    closeSession(session.id);
    await fail(req, session, "Looks like a photo or a screen", { real: round(reading.real ?? 0) });
    return no("picture", true);
  }
  if (problem) return no(problem);

  if (step === "front" && session.purpose === "clock-in" && isFaceTemplate(user.faceEmbedding)) {
    if (frontCovered(user.faceEmbedding, reading)) return no("covered");
  }

  session.readings[step] = reading;
  session.at++;
  if (session.at < session.steps.length) return { ok: true, next: session.steps[session.at] };

  closeSession(session.id);
  return session.purpose === "clock-in" ? finishClockIn(req, session, no) : finishSetUp(req, session, no);
}

async function fail(req: Request, session: FaceSession, reason: string, metadata: Record<string, unknown>, scores?: Scores) {
  if (session.purpose === "clock-in") {
    await AuditLogger.logFaceVerification(req.user!.id, req.user!.organizationId!, false, {
      faceConfidence: scores ? Math.max(0, scores.front * 100) : undefined,
      livenessScore: scores ? scores.real * 100 : undefined,
      locationLatitude: session.fix?.latitude,
      locationLongitude: session.fix?.longitude,
      deviceInfo: AuditLogger.extractDeviceInfo(req),
      failureReason: reason,
      metadata: { action: "in", check: "v2", ...metadata },
    });
  }
  await recordAuthFailure(req);
}

async function finishClockIn(req: Request, session: FaceSession, no: (p: Problem, restart?: boolean) => Reply): Promise<Reply> {
  const user = req.user!;
  const side = session.steps[1] as "left" | "right";
  if (!isFaceTemplate(user.faceEmbedding)) return no("no_match", true);
  const { problem, scores } = compare(user.faceEmbedding, session.readings.front!, session.readings[side]!, side);
  const rounded = { ...Object.fromEntries((["front", "side", "together", "real"] as const).map((k) => [k, round(scores[k])])), parts: scores.parts.map(round) };
  if (process.env.NODE_ENV !== "production") console.log("[face] clock-in", problem ?? "ok", JSON.stringify(rounded));
  if (problem) {
    await fail(req, session, problem === "covered" ? "Face partly covered" : "Face didn't match", { side, scores: rounded }, scores);
    return no(problem, true);
  }
  const open = await getOpenClockIn(user.id);
  if (open && !currentBreak(open)) return no("expired", true);

  const attendance = open ? await backFromBreak(open) : await storage.createAttendanceRecord({
    userId: user.id,
    organizationId: user.organizationId!,
    clockInTime: new Date(),
    date: await todayKeyForOrg(user.organizationId),
    locationId: session.site?.id ?? null,
    checkInMethod: "face",
  });
  await AuditLogger.logFaceVerification(user.id, user.organizationId!, true, {
    faceConfidence: scores.front * 100,
    livenessScore: scores.real * 100,
    locationLatitude: session.fix?.latitude,
    locationLongitude: session.fix?.longitude,
    deviceInfo: AuditLogger.extractDeviceInfo(req),
    metadata: { action: open ? "back" : "in", check: "v2", side, scores: rounded },
  });
  return { ok: true, done: true, attendance, back: !!open };
}

async function finishSetUp(req: Request, session: FaceSession, no: (p: Problem, restart?: boolean) => Reply): Promise<Reply> {
  const user = req.user!;
  const { front, left, right } = session.readings;
  const template = buildTemplate(front!, left!, right!);
  if (!template) return no("changed", true);

  // Otherwise one person could set their face up on a friend's account and clock in for both.
  const colleagues = user.organizationId ? await storage.getAllUsers(user.organizationId) : [];
  if (alreadyTaken(template, colleagues.filter((c) => c.id !== user.id && c.isActive).map((c) => c.faceEmbedding))) {
    console.warn(`[face] user ${user.id} tried to set up a face that is already on another account`);
    return no("taken", true);
  }

  await storage.updateUserFaceEmbedding(user.id, undefined, template);
  console.log(`[face] set up for user ${user.id}`);
  return { ok: true, done: true };
}
