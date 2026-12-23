import type { Express, Request, Response } from "express";
import { z } from "zod";
import type { AttendanceRecord } from "@shared/schema";
import { dateKey, timeHHMM } from "@shared/schema";
import { MAX_SHIFT_HOURS, currentBreak, endBreaks, plainNote, type Break } from "@shared/attendance";
import { comparePasswords, requireAdmin, requireAuth } from "../auth";
import { storage } from "../storage";
import { AuditLogger } from "../lib/audit-logger";
import { backFromBreak, checkSite, getOpenClockIn, whereabouts } from "../lib/clock-in";
import { createAuthRateLimitMiddleware, recordAuthFailure } from "../lib/rate-limiter";
import { annotateRecords, shiftInstants } from "../lib/scheduling";
import { DEFAULT_TZ, addDays, localDateKey, localTimeHHMM, todayKeyForOrg } from "../lib/time";

const DAY = 24 * 60 * 60 * 1000;

const correction = z.object({
  date: dateKey,
  start: timeHHMM,
  end: timeHHMM.nullable(),
  note: z.string().trim().max(200).optional(),
  /** Every break on the card afterwards. Left out = no change. */
  breaks: z.array(z.object({ start: timeHHMM, end: timeHHMM.nullable(), paid: z.boolean() })).max(12).optional(),
});

const problem = (res: Response, error: unknown, message: string) => {
  if (error instanceof z.ZodError) return res.status(400).json({ message: error.errors[0]?.message || message });
  const status = (error as { status?: number })?.status;
  if (status) return res.status(status).json({ message: (error as Error).message });
  console.error(`${message}:`, error);
  return res.status(500).json({ message });
};
const refuse = (message: string, status = 400) => Object.assign(new Error(message), { status });

async function withShifts(req: Request, records: AttendanceRecord[], from: string, to: string, onlyMine: boolean) {
  const orgId = req.user!.organizationId!;
  const org = await storage.getOrganization(orgId);
  const [templates, overrides] = await Promise.all([
    onlyMine ? storage.getShiftTemplatesForUser(req.user!.id) : storage.getShiftTemplatesForOrg(orgId),
    onlyMine ? storage.getShiftsForUser(req.user!.id, from, to) : storage.getShiftsForOrg(orgId, from, to),
  ]);
  return annotateRecords(records, templates, overrides, org?.latenessGraceMinutes ?? 5, org?.timezone || DEFAULT_TZ);
}

/** Turn the times a manager typed into real moments, refusing anything that can't be right. */
async function readTimes(userId: number, body: z.infer<typeof correction>, tz: string, ignoreId?: number) {
  const { startsAt, endsAt } = shiftInstants(body.date, body.start, body.end ?? body.start, tz);
  const clockIn = startsAt;
  const clockOut = body.end ? endsAt : null;
  const soon = Date.now() + 60_000;
  if (clockIn.getTime() > soon || (clockOut && clockOut.getTime() > soon)) throw refuse("That time hasn't happened yet");
  if (!clockOut && Date.now() - clockIn.getTime() > MAX_SHIFT_HOURS * 60 * 60 * 1000) throw refuse("Put in a finish time too");

  const nearby = await storage.getAttendanceForUserRange(userId, addDays(body.date, -1), addDays(body.date, 1));
  const from = clockIn.getTime();
  const to = (clockOut ?? new Date()).getTime();
  const clash = nearby.find((r) => r.id !== ignoreId && new Date(r.clockInTime).getTime() < to && (r.clockOutTime ? new Date(r.clockOutTime).getTime() : Date.now()) > from);
  if (clash) {
    const hhmm = (d: Date | string | null) => (d ? localTimeHHMM(new Date(d), tz) : "now");
    throw refuse(`That overlaps with ${hhmm(clash.clockInTime)} to ${hhmm(clash.clockOutTime)}, which is already on their time card`);
  }
  return { clockInTime: clockIn, clockOutTime: clockOut };
}

/** The breaks as real moments, in order, refusing any that don't fit inside the shift. */
function readBreaks(body: z.infer<typeof correction>, times: { clockInTime: Date; clockOutTime: Date | null }, already: Break[], tz: string): Break[] {
  const from = times.clockInTime.getTime();
  const to = times.clockOutTime?.getTime() ?? Date.now();
  const breaks = !body.breaks ? already : body.breaks.map((b) => {
    let { startsAt, endsAt } = shiftInstants(body.date, b.start, b.end ?? b.start, tz);
    // On a night shift, 01:00 is the next day
    if (startsAt.getTime() < from) [startsAt, endsAt] = [startsAt, endsAt].map((d) => new Date(d.getTime() + DAY));
    return { from: startsAt.toISOString(), to: b.end ? endsAt.toISOString() : null, paid: b.paid };
  });
  const sorted = [...breaks].sort((a, b) => a.from.localeCompare(b.from));
  const end = (b: Break) => (b.to ? Date.parse(b.to) : to);
  if (sorted.some((b) => Date.parse(b.from) < from || end(b) > to || (!b.to && times.clockOutTime))) {
    throw refuse(body.breaks ? "A break has to be between when they started and when they finished" : "There's a break outside those times. Change the break as well.");
  }
  if (sorted.some((b, i) => i > 0 && Date.parse(b.from) < end(sorted[i - 1]))) throw refuse("Two of those breaks overlap");
  return sorted;
}

/** A note someone typed, finished off so the next sentence can follow it. */
const sentence = (note?: string) => (note ? (/[.!?]$/.test(note) ? note : `${note}.`) : "");

const orgTz = async (req: Request) => (await storage.getOrganization(req.user!.organizationId!))?.timezone || DEFAULT_TZ;
const byLine = (req: Request, tz: string) =>
  `${req.user!.firstName} ${req.user!.lastName} on ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: tz })}`;

export function registerAttendanceRoutes(app: Express) {
  /** Clock-ins between two dates: a manager sees everyone's, staff see their own. */
  app.get("/api/attendance", requireAuth, async (req, res) => {
    try {
      const { from: rawFrom, to: rawTo } = z.object({ from: dateKey.optional(), to: dateKey.optional() }).parse(req.query);
      const to = rawTo ?? (await todayKeyForOrg(req.user!.organizationId));
      const from = rawFrom ?? addDays(to, -30);
      if (from > to) throw refuse("The first date is after the last one");
      if ((Date.parse(to) - Date.parse(from)) / DAY > 400) throw refuse("Choose a period of up to a year");
      const onlyMine = req.user!.role !== "admin" || req.query.mine === "1";
      const records = onlyMine
        ? await storage.getAttendanceForUserRange(req.user!.id, from, to)
        : await storage.getAttendanceForOrgRange(req.user!.organizationId!, from, to);
      res.json(await withShifts(req, records, from, to, onlyMine));
    } catch (error) {
      problem(res, error, "Couldn't load the hours");
    }
  });

  app.get("/api/attendance/today", requireAuth, async (req, res) => {
    try {
      const today = await todayKeyForOrg(req.user!.organizationId);
      const records = (await storage.getUserAttendanceRecords(req.user!.id, 10)).filter((r) => r.date === today);
      const last = await storage.getActiveAttendanceRecord(req.user!.id);
      const open = await getOpenClockIn(req.user!.id);
      res.json({
        record: records[0] || null,
        records,
        activeRecord: open ?? null,
        isClockedIn: !!open,
        /** Left open longer than any shift: they forgot to clock out. */
        hasForgottenClockOut: !!last && !open,
      });
    } catch (error) {
      problem(res, error, "Couldn't load today's hours");
    }
  });

  // ── Clock in with a PIN ──
  app.post("/api/clock-in/pin", requireAuth, createAuthRateLimitMiddleware("pinVerification"), async (req, res) => {
    try {
      const user = req.user!;
      const pin = z.object({ pin: z.string().regex(/^\d{4,8}$/, "Your PIN is 4 to 8 numbers") }).parse(req.body ?? {}).pin;
      const log = (ok: boolean, more: Record<string, unknown> = {}, fix?: { latitude: number; longitude: number }) =>
        AuditLogger.logPinVerification(user.id, user.organizationId!, ok, {
          deviceInfo: AuditLogger.extractDeviceInfo(req),
          locationLatitude: fix?.latitude,
          locationLongitude: fix?.longitude,
          ...more,
        } as Parameters<typeof AuditLogger.logPinVerification>[3]);

      if (!user.pinEnabled || !user.pinHash) return res.status(400).json({ code: "no_pin", message: "You haven't set a PIN yet" });
      if (!(await comparePasswords(pin, user.pinHash))) {
        await log(false, { failureReason: "Wrong PIN" });
        await recordAuthFailure(req);
        return res.status(400).json({ code: "wrong_pin", message: "That's not your PIN. Try again." });
      }
      const open = await getOpenClockIn(user.id);
      if (open && !currentBreak(open)) return res.status(409).json({ code: "already_in", message: "You're already clocked in" });
      const site = await checkSite(user.id, req.body?.location);
      if (!site.ok) {
        await log(false, { failureReason: site.reason, metadata: { metresAway: site.metresAway, accuracy: site.fix?.accuracy } }, site.fix);
        return res.status(site.status).json({ code: site.code, message: site.message });
      }
      await storage.markPinUsed(user.id);
      const attendance = open ? await backFromBreak(open) : await storage.createAttendanceRecord({
        userId: user.id,
        organizationId: user.organizationId!,
        clockInTime: new Date(),
        date: await todayKeyForOrg(user.organizationId),
        locationId: site.site?.id ?? null,
        checkInMethod: "pin",
      });
      await log(true, open ? { metadata: { action: "back" } } : {}, site.fix);
      res.json({ attendance, back: !!open });
    } catch (error) {
      problem(res, error, "Couldn't clock you in");
    }
  });

  // ── Start a break. One tap: only coming back needs the check, because that's the part worth faking. ──
  app.post("/api/break/start", requireAuth, async (req, res) => {
    try {
      const open = await getOpenClockIn(req.user!.id);
      if (!open) return res.status(400).json({ code: "not_in", message: "You're not clocked in" });
      if (currentBreak(open)) return res.status(409).json({ code: "on_break", message: "You're already on a break" });
      const rule = (await storage.getOrganization(req.user!.organizationId!))?.breakRule ?? "unpaid";
      if (rule === "off") return res.status(403).json({ code: "off", message: "Your workplace doesn't record breaks" });
      res.json(await storage.updateAttendanceRecord(open.id, { breaks: [...open.breaks, { from: new Date().toISOString(), to: null, paid: rule === "paid" }] }));
    } catch (error) {
      problem(res, error, "Couldn't start your break");
    }
  });

  // ── Clock out. It always works, wherever they are, but a clock-out away from work is noted for the manager. ──
  app.post("/api/clock-out", requireAuth, async (req, res) => {
    try {
      const open = await getOpenClockIn(req.user!.id);
      if (!open) return res.status(400).json({ code: "not_in", message: "You're not clocked in" });
      const note = await whereabouts(req.user!.id, req.body?.location);
      const now = new Date();
      const updated = await storage.updateAttendanceRecord(open.id, { clockOutTime: now, breaks: endBreaks(open.breaks, now), ...(note ? { notes: note } : {}) });
      res.json(updated);
    } catch (error) {
      problem(res, error, "Couldn't clock you out");
    }
  });

  // ── Managers put wrong or missing times right. Who changed what stays on the time card. ──
  app.post("/api/attendance", requireAdmin, async (req, res) => {
    try {
      const body = correction.extend({ userId: z.number().int().positive() }).parse(req.body ?? {});
      const user = await storage.getUser(body.userId);
      if (!user || user.organizationId !== req.user!.organizationId) throw refuse("We couldn't find that person", 404);
      const tz = await orgTz(req);
      const times = await readTimes(user.id, body, tz);
      const record = await storage.createAttendanceRecord({
        userId: user.id,
        organizationId: req.user!.organizationId!,
        date: localDateKey(times.clockInTime, tz),
        ...times,
        breaks: readBreaks(body, times, [], tz),
        checkInMethod: "manual",
        manuallyApprovedBy: req.user!.id,
        notes: [`Added by ${byLine(req, tz)}.`, sentence(body.note)].filter(Boolean).join(" "),
      });
      res.json(record);
    } catch (error) {
      problem(res, error, "Couldn't add that");
    }
  });

  const ownRecord = async (req: Request) => {
    const id = Number(req.params.id);
    const record = Number.isInteger(id) ? await storage.getAttendanceRecord(id) : undefined;
    if (!record || record.organizationId !== req.user!.organizationId) throw refuse("We couldn't find that clock-in", 404);
    return record;
  };

  app.patch("/api/attendance/:id", requireAdmin, async (req, res) => {
    try {
      const record = await ownRecord(req);
      const body = correction.parse(req.body ?? {});
      const tz = await orgTz(req);
      const times = await readTimes(record.userId, body, tz, record.id);
      const hhmm = (d: Date | string | null) => (d ? localTimeHHMM(new Date(d), tz) : "no finish time");
      const rests = record.breaks.map((b) => `from ${hhmm(b.from)} to ${b.to ? hhmm(b.to) : "now"}`).join(" and ");
      const was = `${hhmm(record.clockInTime)} to ${hhmm(record.clockOutTime)}${rests && `, with ${record.breaks.length === 1 ? "a break" : "breaks"} ${rests}`}`;
      const updated = await storage.updateAttendanceRecord(record.id, {
        ...times,
        breaks: readBreaks(body, times, record.breaks, tz),
        date: localDateKey(times.clockInTime, tz),
        manuallyApprovedBy: req.user!.id,
        // Everything that's happened to it stays on the card, not just the last change
        notes: [plainNote(record.notes), `Changed by ${byLine(req, tz)}. It was ${was}.`, sentence(body.note)].filter(Boolean).join(" ").slice(-1000),
      });
      res.json(updated);
    } catch (error) {
      problem(res, error, "Couldn't save that");
    }
  });

  /** A manager has looked at a flagged clock-in and it's fine as it is. */
  app.post("/api/attendance/:id/ok", requireAdmin, async (req, res) => {
    try {
      const record = await ownRecord(req);
      const tz = await orgTz(req);
      const updated = await storage.updateAttendanceRecord(record.id, {
        manuallyApprovedBy: req.user!.id,
        notes: `${plainNote(record.notes)} Checked by ${byLine(req, tz)}.`.trim(),
      });
      res.json(updated);
    } catch (error) {
      problem(res, error, "Couldn't save that");
    }
  });

  app.delete("/api/attendance/:id", requireAdmin, async (req, res) => {
    try {
      const record = await ownRecord(req);
      await storage.deleteAttendanceRecord(record.id);
      console.log(`[attendance] record ${record.id} deleted by user ${req.user!.id}`);
      res.json({ message: "Deleted" });
    } catch (error) {
      problem(res, error, "Couldn't delete that");
    }
  });
}

