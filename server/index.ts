import dotenv from "dotenv";

// Load environment variables from .env file
dotenv.config();

import express, { type Request, Response, NextFunction } from "express";
import compression from "compression";
import { registerRoutes } from "./routes";
import { registerBillingRoutes } from "./routes/billing.routes";
import { registerPinRoutes } from "./routes/pin.routes";
import { registerFaceRoutes } from "./routes/face.routes";
import { registerPasswordRoutes } from "./routes/password.routes";
import { registerScheduleRoutes } from "./routes/schedules.routes";
import { registerStaffRoutes } from "./routes/staff.routes";
import { registerSiteRoutes } from "./routes/site.routes";
import { registerAttendanceRoutes } from "./routes/attendance.routes";
import { registerDemoRoutes } from "./routes/demo.routes";
import { securityHeaders } from "./middleware/security-headers";
import { setupAuth } from "./auth";
import { storage } from "./storage";
import { requireActiveSubscription } from "./middleware/entitlement";
import { demoLimits } from "./middleware/demo-limits";
import { startTrialExpiryReminderJob } from "./jobs/trial-expiry-reminder";
import { startAutoClockoutJob } from "./jobs/auto-clockout";
import { startBillingSyncJob } from "./jobs/sync-billing-quantity";
import { startTidyUpJob } from "./jobs/tidy-up";
import { warmUpFaceCheck } from "./lib/face";
import { getStripeReady } from "./lib/stripe";
import path from "path";
import { fileURLToPath } from "url";
import { log } from "./lib/log";
import { serveSite } from "./lib/static-files";
import { getEnvironment } from "./lib/environment";

const app = express();

// Trust first proxy (Railway, Heroku, etc.) — required for secure cookies behind reverse proxy
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(securityHeaders);

// Raw body parsing for Stripe webhooks (must be before express.json)
app.use("/api/billing/webhook", express.raw({ type: "application/json" }), (req: any, _res, next) => {
  req.rawBody = req.body;
  next();
});

app.use("/api", compression());
// The biggest thing anyone sends as JSON is a workplace's logo and photo
app.use("/api/organization/branding", express.json({ limit: "6mb" }));
app.use(express.json({ limit: "200kb" }));

app.use((req, res, next) => {
  if (!req.path.startsWith("/api")) return next();
  // Railway asks every few seconds, and it would be all the log ever said
  if (req.path === "/api/health") return next();
  const start = Date.now();
  // Only what was asked for and how it went. Never the content, and never the secret part of a set-up link.
  const where = req.path.replace(/^(\/api\/setup\/).+/, "$1…");
  res.on("finish", () => log(`${req.method} ${where} ${res.statusCode} in ${Date.now() - start}ms`));
  next();
});

(async () => {
  // Sessions first, then the entitlement gate, then every API route.
  // (Express only runs middleware for routes registered after it.)
  setupAuth(app);
  app.use(demoLimits);
  app.use("/api", requireActiveSubscription);

  const server = await registerRoutes(app);
  registerBillingRoutes(app);
  registerPinRoutes(app);
  registerFaceRoutes(app);
  registerPasswordRoutes(app);
  registerScheduleRoutes(app);
  registerStaffRoutes(app);
  registerSiteRoutes(app);
  registerAttendanceRoutes(app);
  registerDemoRoutes(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error("Unhandled error:", err);
    if (res.headersSent) return;
    res.status(status).json({ message: status >= 500 ? "Something went wrong on our side. Try again." : err.message });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  const isDev = process.env.NODE_ENV === "development";
  log(`NODE_ENV=${process.env.NODE_ENV}, mode=${isDev ? "development" : "production"}`);

  if (isDev) {
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  } else {
    serveSite(app, path.resolve(path.dirname(fileURLToPath(import.meta.url)), "public"));
  }

  // ALWAYS serve the app on port 5000
  // this serves both the API and the client.
  const port = parseInt(process.env.PORT || "5000");
  server.listen(port, "0.0.0.0", () => {
    log(`serving on port ${port}`);
    log(`Environment: ${getEnvironment()}`);

    // One-off data fix: the manager role no longer exists
    storage
      .migrateManagersToEmployees()
      .then((n) => n && log(`Converted ${n} manager account(s) to employees`))
      .catch((e) => console.error("Manager role migration failed:", e));

    // Start background jobs
    startTrialExpiryReminderJob();
    startAutoClockoutJob();
    startBillingSyncJob();
    startTidyUpJob();
    void getStripeReady();

    // Load the face models once after every deploy: if one is missing, the log says so now and not at somebody's clock-in
    if (!isDev) warmUpFaceCheck();
  });
})();
