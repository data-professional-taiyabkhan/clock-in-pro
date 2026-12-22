import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** A code to scan with a phone's camera. Always dark on white, whatever the theme, so every camera can read it. */
export function Qr({ value, label, className }: { value: string; label: string; className?: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let on = true;
    import("qrcode").then((q) => q.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0E1330", light: "#FFFFFF" } })).then((s) => { if (on) setSvg(s); });
    return () => { on = false; };
  }, [value]);
  return <div role="img" aria-label={label} className={cn("aspect-square overflow-hidden rounded-2xl bg-white p-2 [&_svg]:h-full [&_svg]:w-full", className)} dangerouslySetInnerHTML={{ __html: svg }} />;
}
