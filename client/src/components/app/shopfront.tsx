import { useEffect, useId, useState } from "react";
import { minuteOfDay } from "@/lib/format";
import { shade, typeOn } from "@/lib/colour";
import { cn } from "@/lib/utils";

interface ShopfrontProps {
  name: string;
  colour: string;
  logoUrl?: string | null;
  className?: string;
}

/**
 * The workplace, drawn as a shop on the street: its name over the door, an awning in its own colour, and a
 * street clock that tells the real time. It stands inside the green boundary staff clock in from.
 */
export function Shopfront({ name, colour, logoUrl, className }: ShopfrontProps) {
  const clip = useId();
  const minute = useMinute();
  const label = name.trim() || "Your business";
  const size = Math.min(34, 34 * (13 / Math.max(13, label.length)) * 1.18);
  const stripes = 9;
  const width = 292 / stripes;

  return (
    <svg viewBox="0 0 420 312" role="img" aria-label={`${label}, drawn as a shop`} className={cn("block h-auto w-full", className)}>
      {/* The boundary, most of it on the pavement in front */}
      <ellipse cx="210" cy="266" rx="200" ry="32" className="fill-[#DCE6F7] dark:fill-[#1A2150]" />
      <ellipse cx="210" cy="266" rx="200" ry="32" fill="none" stroke="#3DDC97" strokeWidth="5" />

      {/* Building */}
      <rect x="68" y="34" width="284" height="232" className="fill-[#F7F0E1] dark:fill-[#333A78]" />
      <rect x="60" y="22" width="300" height="15" rx="3" className="fill-[#E3D8BF] dark:fill-[#434B92]" />
      <rect x="68" y="252" width="284" height="14" className="fill-[#D9CDB2] dark:fill-[#282E66]" />

      {/* Sign */}
      <rect x="82" y="48" width="256" height="50" rx="7" fill={shade(colour, 0.62)} />
      {logoUrl ? (
        <>
          <rect x="86" y="52" width="248" height="42" rx="4" fill="#FFFFFF" />
          <image href={logoUrl} x="92" y="55" width="236" height="36" preserveAspectRatio="xMidYMid meet" />
        </>
      ) : (
        <text x="210" y={73 + size * 0.36} textAnchor="middle" fill="#FFFFFF" className="font-brand font-extrabold" fontSize={size} {...(label.length > 24 ? { textLength: 240, lengthAdjust: "spacingAndGlyphs" } : {})}>
          {label}
        </text>
      )}

      {/* Window, lit in the evening */}
      <rect x="82" y="140" width="148" height="100" rx="3" className="fill-[#FFFDF6] dark:fill-[#1C2254]" />
      <clipPath id={clip}><rect x="88" y="146" width="136" height="88" /></clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect x="88" y="146" width="136" height="88" className="fill-[#BFD8F4] dark:fill-[#FFD58A]" />
        <path d="M88 146 L128 146 L88 202 Z" fill="#FFFFFF" opacity="0.4" />
        {[118, 156, 194].map((x) => (
          <g key={x}>
            <path d={`M${x} 146 V166`} stroke="#0E1330" strokeWidth="1.6" />
            <path d={`M${x - 9} 176 A9 9 0 0 1 ${x + 9} 176 Z`} fill="#0E1330" className="dark:fill-[#B5380B]" />
            <circle cx={x} cy="177.5" r="3" className="fill-[#FFF6D8]" />
          </g>
        ))}
        <rect x="88" y="212" width="136" height="24" className="fill-[#8A5A33] dark:fill-[#7A4B2E]" />
        <rect x="88" y="209" width="136" height="5" className="fill-[#A8733F]" />
        <g className="fill-[#F7F0E1]">
          <rect x="102" y="199" width="11" height="10" rx="2" />
          <rect x="117" y="201" width="9" height="8" rx="2" />
          <path d="M160 209 a15 11 0 0 1 30 0 Z" className="fill-[#D9A45B]" />
          <path d="M194 209 a11 8 0 0 1 22 0 Z" className="fill-[#C98840]" />
        </g>
      </g>
      <path d="M156 146 V234" className="stroke-[#FFFDF6] dark:stroke-[#1C2254]" strokeWidth="4" />

      {/* Door */}
      <rect x="248" y="140" width="76" height="126" rx="3" fill={shade(colour, 0.62)} />
      <rect x="258" y="150" width="56" height="72" rx="2" className="fill-[#BFD8F4] dark:fill-[#FFD58A]" />
      <path d="M258 150 L282 150 L258 184 Z" fill="#FFFFFF" opacity="0.4" />
      <rect x="258" y="230" width="56" height="26" rx="2" fill={shade(colour, 0.5)} />
      <circle cx="264" cy="226" r="3.4" className="fill-[#FFD58A]" />
      <rect x="268" y="172" width="36" height="19" rx="3" fill="#FFFFFF" />
      <text x="286" y="186" textAnchor="middle" fontSize="13.5" fill="#0E1330" className="font-brand font-extrabold">Open</text>

      {/* Awning */}
      <g>
        {Array.from({ length: stripes }, (_, i) => {
          const x = 64 + i * width;
          const fill = i % 2 === 0 ? colour : "#FFFFFF";
          return <path key={i} d={`M${x + 6 - (i * 12) / stripes} 104 H${x + width + 6 - ((i + 1) * 12) / stripes} L${x + width} 138 a${width / 2} 9 0 0 1 ${-width} 0 Z`} fill={fill} />;
        })}
        <path d="M70 104 H350 L352 109 H68 Z" fill="#0E1330" opacity="0.18" />
      </g>

      {/* Street clock on a bracket */}
      <path d="M352 118 H382" stroke="#0E1330" strokeWidth="4" className="dark:stroke-[#A9B0E8]" />
      <circle cx="386" cy="118" r="21" fill={shade(colour, 0.62)} />
      <circle cx="386" cy="118" r="16.5" fill="#FFFFFF" />
      {[0, 90, 180, 270].map((a) => <circle key={a} cx="386" cy="105.5" r="1.5" fill="#0E1330" transform={`rotate(${a} 386 118)`} />)}
      <g stroke="#0E1330" strokeLinecap="round">
        <path d="M386 118 V110" strokeWidth="3" transform={`rotate(${minute / 2} 386 118)`} />
        <path d="M386 118 V106" strokeWidth="2.2" transform={`rotate(${minute * 6} 386 118)`} />
      </g>

      {/* Bay tree by the door */}
      <path d="M338 262 V214" stroke="#7A4B2E" strokeWidth="4" />
      <circle cx="338" cy="202" r="17" className="fill-[#1E8F62] dark:fill-[#17694A]" />
      <circle cx="333" cy="197" r="7" className="fill-[#3DB383] dark:fill-[#238A62]" />
      <path d="M327 248 H349 L346 268 H330 Z" fill={colour} stroke={typeOn(colour)} strokeOpacity="0.25" />
    </svg>
  );
}

/** Minutes since midnight at the business, ticking. */
function useMinute() {
  const [minute, setMinute] = useState(() => minuteOfDay(Date.now()));
  useEffect(() => {
    const t = setInterval(() => setMinute(minuteOfDay(Date.now())), 5000);
    return () => clearInterval(t);
  }, []);
  return minute;
}
