/**
 * Renders the Clock-In Pro brand mark to every PNG the app and emails use.
 * Source of truth: client/public/favicon.svg (rounded tile).
 * Run from the repo root:  node scripts/render-brand-icons.cjs
 */
const fs = require("fs");
const path = require("path");
const { Resvg } = require("@resvg/resvg-js");

const publicDir = path.join(__dirname, "..", "client", "public");
const tileSvg = fs.readFileSync(path.join(publicDir, "favicon.svg"), "utf8");

// Full-bleed square for maskable / Apple icons: the OS applies its own mask,
// so the clock sits inside the central safe zone (~80%).
const fullBleedSvg = tileSvg
  .replace(/rx="120"/g, 'rx="0"')
  .replace("scale(11.5)", "scale(9)");

function render(svg, size, file) {
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size }, background: "rgba(0,0,0,0)" }).render().asPng();
  fs.writeFileSync(path.join(publicDir, file), png);
  console.log(`${file.padEnd(26)} ${size}x${size}  ${png.length} bytes`);
}

render(tileSvg, 192, "icon-192.png");
render(tileSvg, 512, "icon-512.png");
render(fullBleedSvg, 192, "icon-maskable-192.png");
render(fullBleedSvg, 512, "icon-maskable-512.png");
render(fullBleedSvg, 180, "apple-touch-icon.png");
render(tileSvg, 32, "favicon-32.png");
render(tileSvg, 96, "email-logo.png");
