import type { NextFunction, Request, Response } from "express";
import { isDemo } from "../lib/demo";

const PEOPLE = "That's switched off in the demo, because it would email a real person. Start for free to add your own team.";
const FACES = "Faces are switched off in the demo, because it would be yours. Start for free to try the face check with your own team.";

/** What the made-up café can't do: reach a real person, or keep a stranger's face or pictures. */
const OFF: { method: string; path: RegExp; when?: (body: Record<string, unknown>) => boolean; message: string }[] = [
  { method: "POST", path: /^\/api\/employees$/, message: PEOPLE },
  { method: "PATCH", path: /^\/api\/employees\/\d+$/, when: (b) => b.email !== undefined, message: PEOPLE },
  { method: "POST", path: /^\/api\/employees\/\d+\/(setup-link|password-reset)$/, message: PEOPLE },
  { method: "PUT", path: /^\/api\/organization\/branding$/, when: (b) => !!b.logoUrl || !!b.wallpaperUrl, message: "Pictures are switched off in the demo. Start for free to add your own." },
  { method: "PUT", path: /^\/api\/organization\/settings$/, when: (b) => b.faceCheck === true, message: FACES },
  { method: "POST", path: /^\/api\/(face\/start|user\/consent)$/, message: FACES },
];

export async function demoLimits(req: Request, res: Response, next: NextFunction) {
  try {
    const rule = req.user && OFF.find((r) => r.method === req.method && r.path.test(req.path) && (!r.when || r.when(req.body ?? {})));
    if (rule && (await isDemo(req.user!.organizationId))) return res.status(403).json({ code: "DEMO", message: rule.message });
    next();
  } catch (error) {
    next(error);
  }
}
