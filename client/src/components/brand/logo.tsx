import { Link } from "wouter";
import { cn } from "@/lib/utils";

interface LogoProps {
  size?: "sm" | "md" | "lg";
  withText?: boolean;
  href?: string | null;
  className?: string;
}

const sizes = {
  sm: { box: "h-8 w-8", text: "text-xl" },
  md: { box: "h-9 w-9", text: "text-2xl" },
  lg: { box: "h-12 w-12", text: "text-4xl" },
};

/**
 * The Clock-In Pro mark: a map pin (on site) holding a clock whose hands form a tick
 * (clocked in), standing in a boundary ring. Same artwork as client/public/favicon.svg.
 */
export function BrandMark({ className, tile = true }: { className?: string; tile?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true" focusable="false">
      {tile && <rect width="512" height="512" rx="120" fill="#2A2580" />}
      <g transform="translate(256 256) scale(6.2) translate(-32 -34.6)">
        <ellipse cx="32" cy="58.4" rx="13.5" ry="3.6" fill="none" stroke="#3DDC97" strokeWidth="2" />
        <path d="M32 58 L17.11 36.13 A18 18 0 1 1 46.89 36.13 Z" fill={tile ? "#FFFFFF" : "currentColor"} />
        <circle cx="32" cy="26" r="12" fill={tile ? "#2A2580" : "hsl(var(--background))"} />
        <g fill={tile ? "#FFFFFF" : "currentColor"}>
          <circle cx="32" cy="16.6" r="1.15" />
          <circle cx="41.4" cy="26" r="1.15" />
          <circle cx="32" cy="35.4" r="1.15" />
          <circle cx="22.6" cy="26" r="1.15" />
        </g>
        <path d="M27.1 21.4 L32 26.3 L39.2 18.6" fill="none" stroke="#3DDC97" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="32" cy="26.3" r="1.7" fill={tile ? "#FFFFFF" : "currentColor"} />
      </g>
    </svg>
  );
}

export function LogoMark({ size = "md", className }: { size?: LogoProps["size"]; className?: string; glow?: boolean }) {
  const s = sizes[size ?? "md"];
  return <BrandMark className={cn("shrink-0 drop-shadow-sm", s.box, className)} />;
}

export function Logo({ size = "md", withText = true, href = "/", className }: LogoProps & { glow?: boolean }) {
  const s = sizes[size];
  const content = (
    <span className={cn("group inline-flex items-center gap-2.5", className)}>
      <LogoMark size={size} className="transition-transform group-hover:-rotate-3" />
      {withText && <span className={cn("whitespace-nowrap font-brand font-extrabold leading-none tracking-[0.01em] text-foreground", s.text)}>Clock-In Pro</span>}
    </span>
  );
  if (!href) return content;
  return (
    <Link href={href} className="inline-flex" aria-label="Clock-In Pro home">
      {content}
    </Link>
  );
}
