/** Serves the built website: compressed ahead of time, and kept by phones for as long as it can't change. */
import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { isCharging } from "./billing";

const MARK = ' data-charging="on"';
/** The website reads this mark to know whether to talk about prices. Without it, everything is free. */
export const markCharging = (page: string) => page.replace(MARK, "").replace("<html", `<html${isCharging() ? MARK : ""}`);

const TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".f16": "application/octet-stream",
};

export function serveSite(app: Express, root: string) {
  if (!fs.existsSync(root)) throw new Error(`Could not find the build directory: ${root}, make sure to build the client first`);

  // Everything the build wrote a .br or .gz copy of (see esbuild.config.js)
  const ready = new Map<string, Set<string>>();
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        const m = /^(.*)\.(br|gz)$/.exec(full);
        if (m) ready.set(m[1], (ready.get(m[1]) ?? new Set()).add(m[2]));
      }
    }
  };
  walk(root);

  for (const file of Array.from(ready.keys()).filter((f) => f.endsWith(".html"))) {
    const page = fs.readFileSync(file, "utf8");
    const marked = markCharging(page);
    if (marked === page) continue;
    fs.writeFileSync(file, marked);
    fs.writeFileSync(`${file}.br`, zlib.brotliCompressSync(marked));
    fs.writeFileSync(`${file}.gz`, zlib.gzipSync(marked));
  }

  // Names under /assets contain a fingerprint of the content, so a file can be kept for good
  const keepFor = (url: string) => (url.startsWith("/assets/") ? "public, max-age=31536000, immutable" : url.startsWith("/video/") ? "public, max-age=2592000" : url.endsWith(".html") ? "no-cache" : "public, max-age=3600");
  const send = (req: express.Request, res: express.Response, url: string): boolean => {
    const file = path.join(root, path.normalize(url));
    const copies = file.startsWith(root + path.sep) ? ready.get(file) : undefined;
    if (!copies) return false;
    const accepts = String(req.headers["accept-encoding"] ?? "");
    const encoding = copies.has("br") && /\bbr\b/.test(accepts) ? "br" : copies.has("gz") && /\bgzip\b/.test(accepts) ? "gz" : null;
    res.set({ Vary: "Accept-Encoding", "Cache-Control": keepFor(url), "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    if (encoding) res.set("Content-Encoding", encoding === "br" ? "br" : "gzip");
    res.sendFile(encoding ? `${file}.${encoding}` : file, { cacheControl: false });
    return true;
  };

  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    let url: string;
    try { url = decodeURIComponent(req.path); } catch { return next(); }
    if (!send(req, res, url)) next();
  });
  app.use(express.static(root, { index: false, setHeaders: (res, file) => { res.set("Cache-Control", keepFor("/" + path.relative(root, file).split(path.sep).join("/"))); } }));

  app.use("/api", (_req, res) => { res.status(404).json({ message: "Not found" }); });
  // A missing file is a 404, not the home page: a phone with an old page open must not get HTML where it expects a script
  app.use("/assets", (_req, res) => { res.status(404).end(); });
  app.use((req, res) => {
    // The same app, with a different preview when the link is shared (see esbuild.config.js)
    const page = /^\/(setup|org)\//.test(req.path) ? "/staff.html" : req.path === "/film" ? "/film.html" : "/index.html";
    if (!send(req, res, page)) res.set("Cache-Control", "no-cache").sendFile(path.join(root, page));
  });
}
