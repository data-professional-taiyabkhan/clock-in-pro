import type { Request } from "express";
import type { Organization } from "@shared/schema";

/** Public, non-sensitive organisation fields (safe for the signed-out sign-in and set-up pages). */
export function publicOrg(org: Organization) {
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    logoUrl: org.logoUrl ?? null,
    brandColor: org.brandColor ?? null,
    wallpaperUrl: org.wallpaperUrl ?? null,
    wallpaperPreset: org.wallpaperPreset ?? null,
    welcomeTitle: org.welcomeTitle ?? null,
    welcomeMessage: org.welcomeMessage ?? null,
    faceCheck: org.faceCheck,
  };
}

export const baseUrlFor = (req: Request) => process.env.APP_URL || `${req.protocol}://${req.get("host")}`;
