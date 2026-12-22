import type { Express, Request, Response } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../auth";
import { storage } from "../storage";

const coordinate = (limit: number) =>
  z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : Number(v)), z.number().min(-limit).max(limit).optional());

const siteSchema = z.object({
  name: z.string().trim().min(1, "Give the site a name").max(80),
  postcode: z.string().trim().toUpperCase().regex(/^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/, "Check the postcode"),
  address: z.string().trim().max(240).nullish(),
  radiusMeters: z.coerce.number().int().min(25, "The boundary can't be smaller than 25 metres").max(2000, "The boundary can't be bigger than 2,000 metres"),
  latitude: coordinate(90),
  longitude: coordinate(180),
  /** Who works here. Left out = no change. */
  staffIds: z.array(z.number().int().positive()).max(1000).optional(),
});

const problem = (res: Response, error: unknown, message: string) => {
  if (error instanceof z.ZodError) return res.status(400).json({ message: error.errors[0]?.message || message });
  console.error(`${message}:`, error);
  return res.status(500).json({ message });
};

async function ownSite(req: Request) {
  const id = Number(req.params.id);
  return (await storage.getActiveLocations(req.user!.organizationId!)).find((s) => s.id === id);
}

export function registerSiteRoutes(app: Express) {
  app.get("/api/locations", requireAuth, async (req, res) => {
    try {
      res.json(await storage.getActiveLocations(req.user!.organizationId!));
    } catch (error) {
      problem(res, error, "Couldn't load your sites");
    }
  });

  /** Who works where, as pairs of ids. */
  app.get("/api/employee-locations", requireAdmin, async (req, res) => {
    try {
      res.json(await storage.getEmployeeLocationPairs(req.user!.organizationId!));
    } catch (error) {
      problem(res, error, "Couldn't load who works where");
    }
  });

  app.get("/api/my-locations", requireAuth, async (req, res) => {
    try {
      const sites = await storage.getEmployeeLocations(req.user!.id);
      res.json(sites.map((s) => ({ id: s.id, name: s.name, radiusMeters: s.radiusMeters })));
    } catch (error) {
      problem(res, error, "Couldn't load your sites");
    }
  });

  app.post("/api/locations", requireAdmin, async (req, res) => {
    try {
      const { staffIds, address, ...site } = siteSchema.parse(req.body ?? {});
      const organizationId = req.user!.organizationId!;
      const created = await storage.createLocation({ ...site, address: address || null, organizationId });
      if (staffIds) await storage.setLocationStaff(organizationId, created.id, staffIds, req.user!.id);
      res.json(created);
    } catch (error) {
      problem(res, error, "Couldn't add the site");
    }
  });

  app.put("/api/locations/:id", requireAdmin, async (req, res) => {
    try {
      const site = await ownSite(req);
      if (!site) return res.status(404).json({ message: "We couldn't find that site" });
      const { staffIds, latitude, longitude, address, ...rest } = siteSchema.parse(req.body ?? {});
      const updated = await storage.updateLocation(site.id, {
        ...rest,
        address: address || null,
        latitude: latitude === undefined ? null : String(latitude),
        longitude: longitude === undefined ? null : String(longitude),
      });
      if (staffIds) await storage.setLocationStaff(req.user!.organizationId!, site.id, staffIds, req.user!.id);
      res.json(updated);
    } catch (error) {
      problem(res, error, "Couldn't save the site");
    }
  });

  app.delete("/api/locations/:id", requireAdmin, async (req, res) => {
    try {
      const site = await ownSite(req);
      if (!site) return res.status(404).json({ message: "We couldn't find that site" });
      await storage.deleteLocation(site.id);
      res.json({ message: "Deleted" });
    } catch (error) {
      problem(res, error, "Couldn't delete the site");
    }
  });
}
