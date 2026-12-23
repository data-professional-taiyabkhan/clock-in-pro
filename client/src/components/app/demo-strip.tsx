import { X } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { DEMO } from "@shared/demo";
import { toast } from "@/hooks/use-toast";
import { leaveDemo, openDemo, type DemoRole } from "@/lib/demo";
import { cleanError } from "@/lib/types";
import { cn } from "@/lib/utils";

const oops = (e: unknown) => { toast({ title: "That didn't work", description: cleanError(e), variant: "destructive" }); };

/** Along the top of the made-up café: who you are in it, and the way out. */
export function DemoStrip({ as }: { as: DemoRole }) {
  const swap = useMutation({ mutationFn: openDemo, onError: oops });
  const leave = useMutation({ mutationFn: leaveDemo, onError: oops });
  const busy = swap.isPending || leave.isPending;
  return (
    <div className="relative z-50 bg-[#0E1330] text-white">
      <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-3 px-3 sm:px-6">
        <p className="mr-auto hidden truncate text-[15px] text-white/80 lg:block">This café is made up. Look round, change things: nothing here reaches anyone.</p>
        <div role="group" aria-label="See it as" className="flex rounded-xl bg-white/10 p-1">
          {([["manager", `${DEMO.manager}, manager`, "Manager"], ["staff", `${DEMO.staff}, staff`, DEMO.staff]] as const).map(([role, long, short]) => (
            <button
              key={role}
              type="button"
              aria-pressed={as === role}
              aria-label={long}
              disabled={busy}
              onClick={() => as !== role && swap.mutate(role)}
              className={cn("h-9 rounded-lg px-3 text-[15px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3DDC97]", as === role ? "bg-white text-[#0E1330]" : "text-white/80 hover:text-white")}
            >
              <span className="sm:hidden">{short}</span><span className="hidden sm:inline">{long}</span>
            </button>
          ))}
        </div>
        <button type="button" disabled={busy} onClick={() => leave.mutate("/signup")} className="ml-auto h-9 whitespace-nowrap rounded-lg bg-[#3DDC97] px-3.5 text-[15px] font-semibold text-[#0E1330] hover:bg-[#5BE6AB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white lg:ml-0">Start for free</button>
        <button type="button" disabled={busy} onClick={() => leave.mutate("/")} aria-label="Leave the demo" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3DDC97]"><X className="h-5 w-5" /></button>
      </div>
    </div>
  );
}
