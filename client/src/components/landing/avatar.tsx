/**
 * Small illustrated staff avatars for the marketing pages. Original, generic characters
 * (not real people), drawn in SVG so they stay crisp at any size.
 */
export type HairStyle = "short" | "curly" | "long" | "bun" | "buzz" | "hijab";

export interface AvatarLook {
  skin: string;
  hair: string;
  style: HairStyle;
  top: string;
  backdrop?: string;
}

export const LOOKS = {
  amara: { skin: "#7A4B2E", hair: "#1E1410", style: "curly", top: "#4F46E5", backdrop: "#E3E1FF" },
  ben: { skin: "#F1C9A8", hair: "#6B4226", style: "short", top: "#10A37F", backdrop: "#D7F5EA" },
  priya: { skin: "#B9784F", hair: "#141012", style: "long", top: "#D9467A", backdrop: "#FBDCE7" },
  jane: { skin: "#EFC3A4", hair: "#8E8A93", style: "long", top: "#262257", backdrop: "#DCE4FF" },
  you: { skin: "#C98F68", hair: "#2F3B6B", style: "hijab", top: "#0E7490", backdrop: "#D3EEF5" },
  kwame: { skin: "#5A3622", hair: "#120C09", style: "buzz", top: "#D97706", backdrop: "#FCE8C8" },
  sofia: { skin: "#E8B48F", hair: "#9A4B1F", style: "bun", top: "#7C3AED", backdrop: "#ECE1FF" },
} satisfies Record<string, AvatarLook>;

function Hair({ style, colour, layer }: { style: HairStyle; colour: string; layer: "back" | "front" }) {
  if (layer === "back") {
    if (style === "long") return <path d="M19.5 27c0-10 5.6-16.5 12.5-16.5S44.5 17 44.5 27v18h-25z" fill={colour} />;
    if (style === "hijab") return <path d="M17.5 30c0-11 6.5-18.5 14.5-18.5S46.5 19 46.5 30c0 6-1.6 11-4.5 14.5H22c-2.9-3.5-4.5-8.5-4.5-14.5z" fill={colour} />;
    return null;
  }
  switch (style) {
    case "short":
      return <path d="M20.6 25.5c-.2-8 4.8-13 11.4-13 6.8 0 11.8 5 11.4 12.6-2.6-3.3-6.6-5.2-11.4-5.2-4.6 0-8.8 2-11.4 5.6z" fill={colour} />;
    case "buzz":
      return <path d="M21.3 23.5c.9-6.4 5.2-10.3 10.7-10.3s9.8 3.9 10.7 10.3c-2.8-2.4-6.6-3.7-10.7-3.7s-7.9 1.3-10.7 3.7z" fill={colour} opacity={0.9} />;
    case "curly":
      return (
        <g fill={colour}>
          {[
            [22, 22, 4.2],
            [26, 16.5, 4.6],
            [32, 14.2, 4.8],
            [38, 16.5, 4.6],
            [42, 22, 4.2],
            [20.6, 27.5, 3.2],
            [43.4, 27.5, 3.2],
          ].map(([cx, cy, r]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
          ))}
        </g>
      );
    case "long":
      return <path d="M20.4 27c.4-8.6 5.2-14 11.6-14s11.2 5.4 11.6 14c-3.4-2.9-7.4-6.6-9.6-9.8-2.6 3.8-7.8 7.6-13.6 9.8z" fill={colour} />;
    case "bun":
      return (
        <g fill={colour}>
          <circle cx={32} cy={10.5} r={5} />
          <path d="M20.6 25.5c-.2-8 4.8-13 11.4-13s11.6 5 11.4 13c-2.9-3.6-6.9-5.4-11.4-5.4s-8.5 1.8-11.4 5.4z" />
        </g>
      );
    case "hijab":
      return <path d="M20 26.5c.8-8.4 5.8-13.5 12-13.5s11.2 5.1 12 13.5c-3.1-3.6-7.2-5.6-12-5.6s-8.9 2-12 5.6z" fill={colour} opacity={0.95} />;
  }
}

export function Avatar({ look, size = 40, title, className }: { look: AvatarLook; size?: number; title?: string; className?: string }) {
  const id = `av-${look.top.slice(1)}-${look.style}`;
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={className}
    >
      <defs>
        <clipPath id={id}>
          <circle cx={32} cy={32} r={32} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect width={64} height={64} fill={look.backdrop ?? "#E8EAF6"} />
        <Hair style={look.style} colour={look.hair} layer="back" />
        <path d="M9 66c2.2-12.6 11.8-20 23-20s20.8 7.4 23 20z" fill={look.top} />
        {look.style !== "hijab" && <rect x={27.5} y={35} width={9} height={11} rx={3.5} fill={look.skin} />}
        <ellipse cx={32} cy={27.5} rx={11.2} ry={12.6} fill={look.skin} />
        <Hair style={look.style} colour={look.hair} layer="front" />
        <circle cx={27.6} cy={28.4} r={1.35} fill="#1A1838" />
        <circle cx={36.4} cy={28.4} r={1.35} fill="#1A1838" />
        <path d="M28.6 33.4c1 1.1 2.1 1.6 3.4 1.6s2.4-.5 3.4-1.6" fill="none" stroke="#1A1838" strokeWidth={1.4} strokeLinecap="round" />
      </g>
    </svg>
  );
}
