import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import QRCode from "qrcode";
import type { Org } from "@/lib/session";
import { colourOf } from "@/lib/colour";
import { BrandMark } from "@/components/brand/logo";
import { Shopfront } from "@/components/app/shopfront";

/** An A4 page for the wall: the shop, a code to scan, and what to do. Prints from this page, with nothing else on it. */
export async function openPoster(org: Org, url: string) {
  const code = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0E1330", light: "#FFFFFF" } });
  const host = document.createElement("div");
  host.className = "print-only";
  document.body.appendChild(host);
  const root = createRoot(host);
  flushSync(() => root.render(<Poster org={org} url={url} code={code} />));
  const page = document.documentElement.classList;
  const night = page.contains("dark");
  page.remove("dark");
  page.add("printing");
  const tidy = () => { page.remove("printing"); page.toggle("dark", night); root.unmount(); host.remove(); window.removeEventListener("afterprint", tidy); };
  window.addEventListener("afterprint", tidy);
  // Give the logo a moment to load
  await Promise.all(Array.from(host.querySelectorAll("image")).map((i) => new Promise<void>((done) => { const p = new Image(); p.onload = p.onerror = () => done(); p.src = i.getAttribute("href") ?? ""; })));
  window.print();
}

const Poster = ({ org, url, code }: { org: Org; url: string; code: string }) => (
  <div className="flex h-[277mm] w-[190mm] flex-col items-center justify-between text-center text-[#0E1330]">
    <div className="w-[118mm]"><Shopfront name={org.name} colour={colourOf(org)} logoUrl={org.logoUrl} /></div>
    <div>
      <p className="font-brand text-[27mm] font-extrabold leading-[0.9]">Clock in here</p>
      <p className="mt-[4mm] text-[6.4mm] leading-snug">Point your phone's camera at the code, then press Clock in.</p>
    </div>
    <div className="h-[72mm] w-[72mm] [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: code }} />
    <div>
      <p className="text-[4.6mm]">No camera handy? Type this in: <b>{url.replace(/^https?:\/\//, "")}</b></p>
      <p className="mt-[6mm] flex items-center justify-center gap-[2mm] font-brand text-[6mm] font-extrabold"><BrandMark className="h-[8mm] w-[8mm]" /> Clock-In Pro</p>
    </div>
  </div>
);
