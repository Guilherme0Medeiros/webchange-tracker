import { cn } from "@/lib/utils";

export function RadarMark({ className }: { className?: string }) {
  return <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" className={cn("h-9 w-9 shrink-0", className)}>
    <circle cx="20" cy="20" r="16" stroke="currentColor" strokeDasharray="1 3" />
    <circle cx="20" cy="20" r="10" stroke="currentColor" opacity=".45" />
    <path d="M20 1v8m0 22v8M1 20h8m22 0h8M20 20l10-10" stroke="currentColor" />
    <circle cx="20" cy="20" r="2" fill="currentColor" />
    <circle cx="30" cy="10" r="3" className="fill-signal" />
  </svg>;
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return <span className="inline-flex items-center gap-3" role="img" aria-label="WebChange Radar">
    <RadarMark />
    <span aria-hidden="true"><span className="block font-mono text-[9px] uppercase leading-4 tracking-[.22em] text-muted">WebChange</span>
      <span className={cn("block font-mono text-xl font-medium leading-6 tracking-[.13em]", compact && "text-lg")}>RADAR<span className="text-signal">.</span></span>
    </span>
  </span>;
}
