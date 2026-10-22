import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function MetricCard({ label, value, description, icon: Icon, alert = false }: { label: string; value: number; description: string; icon: LucideIcon; alert?: boolean }) {
  const numberSize = value >= 10_000_000 ? "text-lg sm:text-3xl" : value >= 10_000 ? "text-2xl sm:text-4xl" : "text-[40px] sm:text-[48px]";
  return <Card className="relative rounded-none border-0 p-5 sm:p-6">
    <div className="flex items-center justify-between gap-2"><p className="text-xs text-muted">{label}</p><Icon aria-hidden="true" className={cn("h-4 w-4 text-muted", alert && value > 0 && "text-danger")} /></div>
    <p className={cn("my-5 font-mono font-light leading-none tracking-[-.07em] tabular-nums", numberSize, alert && value > 0 && "text-danger")}>{String(value).padStart(2, "0")}</p>
    <p className="font-mono text-[9px] uppercase tracking-[.1em] text-muted">{description}</p>
  </Card>;
}
