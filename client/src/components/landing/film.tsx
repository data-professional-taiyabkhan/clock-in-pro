import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FilmHandle { play: () => void }

/** The film. Nothing but its cover is downloaded until someone presses play. */
export const Film = forwardRef<FilmHandle, { className?: string }>(function Film({ className }, ref) {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const play = () => {
    setStarted(true);
    video.current?.play().catch(() => undefined);
  };
  useImperativeHandle(ref, () => ({ play }));

  return (
    <div className={cn("relative aspect-video overflow-hidden rounded-2xl bg-[#0E1330] sm:rounded-3xl", className)}>
      <video ref={video} className="h-full w-full" preload="none" playsInline controls={started} poster={window.innerWidth < 700 ? "/video/cover-small.webp" : "/video/cover.webp"} onEnded={() => { video.current?.load(); setStarted(false); }}>
        <source src="/video/clock-in-pro-1080.mp4" type="video/mp4" media="(min-width: 900px)" />
        <source src="/video/clock-in-pro-720.mp4" type="video/mp4" />
      </video>
      {!started && (
        <button type="button" onClick={play} className="group absolute inset-0 text-left focus-visible:outline-none" aria-label="Play the film, 88 seconds with sound">
          <span className="absolute bottom-[6%] left-[4%] inline-flex items-center gap-3 rounded-full bg-[#0E1330]/85 py-2 pl-2 pr-5 text-white shadow-xl transition-transform group-hover:scale-[1.04] group-focus-visible:ring-4 group-focus-visible:ring-[#3DDC97] sm:gap-4 sm:py-2.5 sm:pl-2.5 sm:pr-7">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-[#3DDC97] text-[#0E1330] sm:h-16 sm:w-16"><Play className="ml-0.5 h-5 w-5 fill-current sm:h-7 sm:w-7" /></span>
            <span className="font-brand text-2xl font-extrabold leading-none sm:text-[2.1rem]">Play the film</span>
            <span className="text-sm text-white/75 sm:text-base">1:28</span>
          </span>
        </button>
      )}
    </div>
  );
});
