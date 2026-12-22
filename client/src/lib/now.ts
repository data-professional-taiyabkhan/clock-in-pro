import { useEffect, useState } from "react";

const untilNext = () => Math.min(10_000, 60_000 - (Date.now() % 60_000) + 50);

/** The time, kept in step with the minute, and put right the moment someone comes back to the page. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => { setNow(Date.now()); t = setTimeout(tick, untilNext()); };
    t = setTimeout(tick, untilNext());
    const wake = () => { if (document.visibilityState === "visible") setNow(Date.now()); };
    document.addEventListener("visibilitychange", wake);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", wake); };
  }, []);
  return now;
}
