/** Working with a workplace's own colour, which could be anything. */
const HEX = /^#?([0-9a-f]{6})$/i;
export const isHex = (v?: string | null): v is string => !!v && HEX.test(v.trim());

const channels = (hex: string) => {
  const n = parseInt(HEX.exec(hex.trim())![1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const light = (hex: string) => {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

/** White or dark type, whichever reads better on this colour. */
export const typeOn = (hex: string) => (contrast(hex, "#FFFFFF") >= contrast(hex, "#0E1330") ? "#FFFFFF" : "#0E1330");

/** The colour, made darker (towards 0) or left alone (1). */
export const shade = (hex: string, k: number) => `rgb(${channels(hex).map((v) => Math.round(v * k)).join(" ")})`;

/** The first version of sign-in pages had gradient backgrounds. Each becomes an awning colour. */
const OLD_BACKGROUNDS: Record<string, string> = { aurora: "#4F46E5", ocean: "#0369A1", sunset: "#C2410C", forest: "#15803D", graphite: "#374151", rose: "#BE123C" };
export const DEFAULT_COLOUR = "#2A2580";
export const colourOf = (org?: { brandColor?: string | null; wallpaperPreset?: string | null } | null) =>
  isHex(org?.brandColor) ? org!.brandColor! : OLD_BACKGROUNDS[org?.wallpaperPreset ?? ""] ?? DEFAULT_COLOUR;
