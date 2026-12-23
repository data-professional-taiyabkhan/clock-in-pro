import { build } from "esbuild";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Write .br and .gz copies next to every text-like file, so the server never compresses anything on the fly. */
function compressSite(dir) {
  let before = 0;
  let after = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const [b, a] = compressSite(file);
      before += b;
      after += a;
    } else if (/\.(js|css|html|svg|json|wasm|f16|txt|webmanifest)$/.test(entry.name)) {
      const data = fs.readFileSync(file);
      const br = zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } });
      fs.writeFileSync(`${file}.br`, br);
      fs.writeFileSync(`${file}.gz`, zlib.gzipSync(data, { level: 9 }));
      before += data.length;
      after += br.length;
    }
  }
  return [before, after];
}

/** The same page with a different preview, for links that go somewhere else. */
function writePreview(dir, name, swaps) {
  let page = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  for (const [from, to] of swaps) {
    if (!from.test(page)) throw new Error(`index.html has changed: couldn't find ${from}`);
    page = page.replace(from, to);
  }
  fs.writeFileSync(path.join(dir, name), page);
}

const TITLE = /(og:title" content=")[^"]*/;
const ABOUT = /(og:description" content=")[^"]*/;
/** Set-up and sign-in links go to staff, who don't need the sales pitch in the preview, or a place in Google. */
const STAFF = [
  [/content="index, follow"/, 'content="noindex"'],
  [TITLE, "$1Clock in on your phone"],
  [ABOUT, "$1Open this on the phone you'll use at work."],
  [/(og:image" content="[^"]*)og\.jpg/, "$1icon-512.png"],
  [/\s*<meta property="og:image:width"[^>]*>\s*<meta property="og:image:height"[^>]*>/, ""],
  [/summary_large_image/, "summary"],
];
const FILM = [
  [TITLE, "$1Clock-In Pro, the film (1:28)"],
  [ABOUT, "$1It's five past eight. Has anyone opened up the shop?"],
  [/(og:image" content="[^"]*)og\.jpg/, "$1film-og.jpg"],
];

try {
  writePreview(path.join(here, "dist/public"), "staff.html", STAFF);
  writePreview(path.join(here, "dist/public"), "film.html", FILM);
  await build({
    // The face check runs in its own thread, so it's a file of its own
    entryPoints: { index: "server/index.ts", "face-worker": "server/lib/face/worker.ts" },
    bundle: true,
    platform: "node",
    format: "esm",
    outdir: "dist",
    packages: "external",
    alias: { "@shared": path.join(here, "shared") },
    resolveExtensions: [".ts", ".js", ".json"],
    sourcemap: true,
    target: "node20",
  });
  const [before, after] = compressSite(path.join(here, "dist/public"));
  console.log(`✅ Server built. Website ${(before / 1024).toFixed(0)} KB, ${(after / 1024).toFixed(0)} KB compressed`);
} catch (error) {
  console.error("❌ Build failed:", error);
  process.exit(1);
}
