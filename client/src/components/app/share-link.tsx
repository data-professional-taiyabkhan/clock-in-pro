import { useState, type ReactNode } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Qr } from "./qr";

/** A link someone needs on their phone: scan it, send it, or copy it. */
export function ShareLink({ url, title, scan, message }: { url: string; title: string; scan: ReactNode; message: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt("Copy this link", url); }
  };
  const canShare = typeof navigator.share === "function";
  return (
    <div className="flex flex-col items-center gap-5 rounded-3xl border border-border bg-card p-5 sm:flex-row sm:items-stretch">
      <Qr value={url} label={title} className="w-44 shrink-0 border border-border" />
      <div className="flex w-full min-w-0 flex-1 flex-col justify-center gap-3 text-center sm:text-left">
        <div className="text-base leading-relaxed">{scan}</div>
        <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
          <Button type="button" variant="outline" onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy the link"}</Button>
          {canShare && <Button type="button" variant="outline" onClick={() => navigator.share({ title, text: message, url }).catch(() => undefined)}><Share2 />Send it</Button>}
        </div>
      </div>
    </div>
  );
}
