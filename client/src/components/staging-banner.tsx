/** Test copies say so, so nobody mistakes one for the real thing. */
export function StagingBanner() {
  const env = (import.meta.env.VITE_APP_ENV || "production").toLowerCase();
  if (env === "production") return null;
  return <p className="bg-[#FFB23E] px-3 py-1 text-center text-sm font-semibold text-[#0E1330]">Test copy ({env}). Not for real customers.</p>;
}
