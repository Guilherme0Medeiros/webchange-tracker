import Link from "next/link";
import { ArrowUpRight, Globe2 } from "lucide-react";
import type { Monitor } from "@/lib/api";
import { dateTime } from "@/lib/utils";
import { StatusBadge } from "@/components/status-badge";

export function MonitorRow({ monitor }: { monitor: Monitor }) {
  const overdue = monitor.status === "active" && monitor.nextCheckAt !== null && new Date(monitor.nextCheckAt).getTime() <= Date.now();
  const interval = monitor.intervalMinutes === 60 ? "1 hora" : monitor.intervalMinutes === 360 ? "6 horas" : "24 horas";
  return <Link href={`/monitors/${monitor.id}`} className="group grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 border-l-2 border-l-transparent px-4 py-5 transition-colors hover:border-l-signal hover:bg-elevated/70 sm:px-5 lg:grid-cols-[minmax(0,1fr)_90px_170px_18px]">
    <div className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted transition-colors group-hover:text-foreground"><Globe2 className="h-4 w-4" aria-hidden="true" /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-[13px] font-medium">{monitor.name}</span><StatusBadge tone={monitor.status === "active" ? "success" : "neutral"}>{monitor.status === "active" ? "Ativo" : "Pausado"}</StatusBadge></div><p className="mt-1.5 truncate font-mono text-[10px] text-muted" title={monitor.url}>{monitor.url}</p></div></div>
    <span className="hidden font-mono text-[11px] text-muted lg:block">{interval}</span>
    <div className="col-span-2 text-[11px] lg:col-span-1"><p className={overdue ? "text-signal" : "text-muted"}>{monitor.status === "paused" ? "Agendamento pausado" : overdue ? "Aguardando verificação" : `Previsto: ${dateTime(monitor.nextCheckAt)}`}</p><p className="mt-1 text-muted">Última: {dateTime(monitor.lastCheckedAt)}</p><p className="mt-1 font-mono text-[10px] text-muted lg:hidden">Frequência: {interval}</p></div>
    <ArrowUpRight className="col-start-2 row-start-1 h-4 w-4 text-muted transition-colors group-hover:text-foreground lg:col-start-auto lg:row-start-auto" aria-hidden="true" />
  </Link>;
}
