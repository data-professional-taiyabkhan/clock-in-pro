import type { Express, Request, Response } from "express";
import { z } from "zod";
import { signIn } from "../auth";
import { storage } from "../storage";
import { clearDemos, closeDemo, isDemo, openDemo, sameDemoAs } from "../lib/demo";
import { RateLimiter } from "../lib/rate-limiter";
import { toSafeUser } from "../lib/safe-user";

const choice = z.object({ as: z.enum(["manager", "staff"]) });

/** Who they really are, if they were signed in to their own workplace before they came to look round. */
const before = (req: Request) => (req.session as { before?: number }).before;

export function registerDemoRoutes(app: Express) {
  // ── Look round a made-up café, or see it as the other person. No account and no email. ──
  app.post("/api/demo", async (req: Request, res: Response) => {
    try {
      const { as } = choice.parse(req.body ?? {});
      const inside = !!req.user && (await isDemo(req.user.organizationId));
      let next = inside ? await sameDemoAs(req.user!, as) : undefined;
      if (!next) {
        const { allowed } = await RateLimiter.checkLimit("demo", undefined, req.ip);
        if (!allowed) return res.status(429).json({ message: "You've opened a lot of these. Have a break, and try again in an hour." });
        const people = await openDemo();
        next = (await storage.getUser(people[as]))!;
        clearDemos().catch((error) => console.error("[demo] couldn't clear old ones:", error));
      }
      await signIn(req, next.id, inside ? before(req) : req.user?.id);
      res.json(toSafeUser(next));
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ message: "Choose the manager or someone on the team" });
      console.error("[demo] couldn't open:", error);
      res.status(500).json({ message: "The demo didn't open. Try again in a minute." });
    }
  });

  // ── Back to where they were: their own workplace, or nowhere ──
  app.post("/api/demo/leave", async (req: Request, res: Response) => {
    try {
      if (!req.user || !(await isDemo(req.user.organizationId))) return res.json({ user: req.user ? toSafeUser(req.user) : null });
      const cafe = req.user.organizationId!;
      const id = before(req);
      const own = id ? await storage.getUser(id) : undefined;
      if (own?.isActive) await signIn(req, own.id);
      else await new Promise<void>((resolve) => req.session.destroy(() => resolve()));
      closeDemo(cafe).catch((error) => console.error("[demo] couldn't clear one away:", error));
      res.json({ user: own?.isActive ? toSafeUser(own) : null });
    } catch (error) {
      console.error("[demo] couldn't leave:", error);
      res.status(500).json({ message: "That didn't work. Try again." });
    }
  });
}
