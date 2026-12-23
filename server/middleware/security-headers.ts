import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { NextFunction, Request, Response } from "express";

const production = process.env.NODE_ENV !== "development";

/** The page has one small inline script (it sets light or dark before the first paint). Allow exactly that one. */
function inlineScripts(): string {
  try {
    const page = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "public/index.html"), "utf8");
    return Array.from(page.matchAll(/<script>([\s\S]*?)<\/script>/g), (m) => `'sha256-${crypto.createHash("sha256").update(m[1]).digest("base64")}'`).join(" ");
  } catch {
    return "";
  }
}

const policy = (script: string) =>
  [
    "default-src 'self'",
    `script-src 'self' ${script}`,
    "style-src 'self' 'unsafe-inline'",
    // The map a manager puts their site on
    "img-src 'self' data: blob: https://tile.openstreetmap.org",
    "font-src 'self'",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "connect-src 'self' https://api.postcodes.io",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");

let modern = "";
let older = "";

/** iPhones on iOS 15 and earlier only run WebAssembly (the face guide) when eval is allowed as well. */
const isOlderSafari = (agent = "") => /Version\/(?:9|1[0-5])\.[\d.]+.*Safari/.test(agent) && !/Chrome|Android/.test(agent);

export function securityHeaders(req: Request, res: Response, next: NextFunction) {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()",
  });
  if (production) {
    if (!modern) {
      const inline = inlineScripts();
      modern = policy(`'wasm-unsafe-eval' ${inline}`);
      older = policy(`'wasm-unsafe-eval' 'unsafe-eval' ${inline}`);
    }
    res.set("Strict-Transport-Security", "max-age=31536000");
    res.set("Content-Security-Policy", isOlderSafari(req.headers["user-agent"]) ? older : modern);
  }
  next();
}
