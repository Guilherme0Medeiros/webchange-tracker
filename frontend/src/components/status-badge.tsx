import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function StatusBadge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "success" | "danger" | "signal" }) {
  return <span className={cn("inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-[10px] leading-none", {
    neutral: "border-border text-muted", success: "border-success/25 bg-success/5 text-success",
    danger: "border-danger/25 bg-danger/5 text-danger", signal: "border-signal/25 bg-signal/5 text-signal",
  }[tone])}><span className="h-1 w-1 rounded-full bg-current" aria-hidden="true" />{children}</span>;
}
