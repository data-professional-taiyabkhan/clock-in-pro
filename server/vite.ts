/** Development only: Vite serves the website and reloads it as files change. Loaded on demand, so production never pays for it. */
import type { Express } from "express";
import fs from "fs";
import type { Server } from "http";
import path from "path";
import { pathToFileURL } from "url";
import { markCharging } from "./lib/static-files";

export async function setupVite(app: Express, server: Server) {
  const { createServer } = await import("vite");
  const configFile = pathToFileURL(path.resolve(process.cwd(), "vite.config.ts")).href;
  const { default: viteConfig } = await import(/* @vite-ignore */ configFile);

  const vite = await createServer({
    ...viteConfig,
    configFile: false,
    server: { middlewareMode: true, hmr: { server }, allowedHosts: true },
    appType: "custom",
  });

  app.use((req, res, next) => (req.originalUrl.startsWith("/api") ? next() : vite.middlewares.handle(req, res, next)));
  app.use(async (req, res, next) => {
    if (req.originalUrl.startsWith("/api")) return next();
    try {
      const page = await fs.promises.readFile(path.resolve(process.cwd(), "client/index.html"), "utf-8");
      res.status(200).set({ "Content-Type": "text/html" }).end(await vite.transformIndexHtml(req.originalUrl, markCharging(page)));
    } catch (error) {
      vite.ssrFixStacktrace(error as Error);
      next(error);
    }
  });
}
