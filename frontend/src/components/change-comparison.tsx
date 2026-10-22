import { ChevronDown, FileText, GitCompareArrows, Minus, Plus } from "lucide-react";
import type { ChangeDetail } from "@/lib/api";
import { dateTime } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/feedback";

export function ChangeComparison({ change }: { change: ChangeDetail }) {
  return <div className="space-y-6">
    <Card className="overflow-hidden">
      <div className="instrument-grid flex flex-wrap items-center justify-between gap-5 border-b border-border px-5 py-5 sm:px-6">
        <div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-md border border-control bg-surface"><GitCompareArrows className="h-5 w-5" aria-hidden="true" /></div><div><p className="eyebrow">Alteração registrada</p><p className="mt-1.5 font-mono text-xs">{dateTime(change.detectedAt)}</p></div></div>
        <div className="flex items-center gap-5 font-mono text-sm tabular-nums"><span className="flex items-baseline gap-2 text-danger"><span className="text-xl">−{change.removed.length}</span><span className="text-[10px]">removidos</span></span><span className="h-6 w-px bg-border" aria-hidden="true" /><span className="flex items-baseline gap-2 text-success"><span className="text-xl">+{change.added.length}</span><span className="text-[10px]">adicionados</span></span></div>
      </div>
      <div className="grid divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        <DiffPanel kind="removed" lines={change.removed} />
        <DiffPanel kind="added" lines={change.added} />
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-border bg-background/50 px-5 py-3 text-[10px] leading-5 text-muted sm:px-6"><span>A numeração é local aos trechos exibidos.</span><span className="font-mono">− Remoção<span className="mx-3 text-control">/</span>+ Adição</span></div>
    </Card>
    <details className="group overflow-hidden rounded-lg border border-border bg-surface">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-5 transition-colors hover:bg-elevated sm:px-6 [&::-webkit-details-marker]:hidden"><span className="flex items-center gap-3 text-xs font-medium"><FileText className="h-4 w-4 text-muted" aria-hidden="true" />Ver versões completas</span><ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
      <div className="grid border-t border-border lg:grid-cols-2 lg:divide-x lg:divide-border"><FullVersion title="Antes" text={change.oldText} /><FullVersion title="Depois" text={change.newText} /></div>
    </details>
  </div>;
}

function DiffPanel({ kind, lines }: { kind: "removed" | "added"; lines: string[] }) {
  const removed = kind === "removed";
  const label = removed ? "Removido" : "Adicionado";
  const Icon = removed ? Minus : Plus;
  return <section aria-label={label} className="min-w-0">
    <div className={`flex items-center justify-between gap-3 border-b border-border px-5 py-4 ${removed ? "bg-danger/[.07]" : "bg-success/[.07]"}`}>
      <div className="flex items-center gap-2.5"><Icon className={`h-4 w-4 ${removed ? "text-danger" : "text-success"}`} aria-hidden="true" /><h2 className="text-xs font-medium">{label}</h2></div><span className="font-mono text-[9px] uppercase tracking-wider text-muted">{removed ? "Versão anterior" : "Versão atual"}</span>
    </div>
    {lines.length ? <ol aria-label={`Trechos ${removed ? "removidos" : "adicionados"}`} className={`min-h-60 py-3 ${removed ? "bg-danger/[.025]" : "bg-success/[.025]"}`}>
      {lines.map((line, index) => <li key={index} className={`diff-row ${removed ? "bg-danger/[.035]" : "bg-success/[.035]"}`}><span className="diff-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><span className={`select-none font-mono ${removed ? "text-danger" : "text-success"}`} aria-hidden="true">{removed ? "−" : "+"}</span><code className="min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{line || "\u00a0"}</code></li>)}
    </ol> : <div className="p-4"><EmptyState title={removed ? "Nada removido" : "Nada adicionado"} description={removed ? "Esta mudança apenas adicionou texto." : "Esta mudança apenas removeu texto."} /></div>}
  </section>;
}

function FullVersion({ title, text }: { title: string; text: string }) {
  return <section aria-label={`Versão completa: ${title}`} className="min-w-0 p-5 sm:p-6"><h3 className="eyebrow mb-4">{title}</h3><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-background p-4 text-xs leading-7 text-muted [overflow-wrap:anywhere]">{text}</pre></section>;
}
