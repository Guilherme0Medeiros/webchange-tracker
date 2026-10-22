import { AlertCircle, ArrowLeft, ArrowRight, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Loading() {
  return <div className="flex items-center gap-3 rounded-lg border border-border bg-surface px-6 py-10 text-xs text-muted" role="status">
    <ScanLine className="h-4 w-4 animate-pulse text-signal" aria-hidden="true" />Carregando...
  </div>;
}
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="rounded-lg border border-danger/30 bg-danger/5 p-5 text-sm text-danger" role="alert">
    <div className="flex items-start gap-3"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><p>{message}</p></div>
    {retry && <Button className="mt-4" variant="outline" onClick={retry}>Tentar novamente</Button>}
  </div>;
}
export function EmptyState({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return <div className="flex flex-col items-center rounded-lg border border-dashed border-control bg-surface px-6 py-14 text-center">
    <div className="instrument-grid mb-5 flex h-16 w-16 items-center justify-center rounded-full border border-border"><ScanLine className="h-6 w-6 text-muted" aria-hidden="true" /></div>
    <h2 className="text-sm font-medium">{title}</h2><p className="mt-2 max-w-sm text-xs leading-6 text-muted">{description}</p>{action && <div className="mt-5">{action}</div>}
  </div>;
}
export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (page: number) => void }) {
  if (total <= pageSize) return null;
  return <nav aria-label="Paginação" className="flex flex-wrap items-center justify-between gap-3 pt-5 text-xs text-muted">
    <span className="font-mono text-[10px]">Página {page} de {Math.ceil(total / pageSize)}</span><div className="flex gap-2">
      <Button size="sm" variant="outline" disabled={page === 1} onClick={() => onChange(page - 1)}><ArrowLeft className="h-3 w-3" aria-hidden="true" />Anterior</Button>
      <Button size="sm" variant="outline" disabled={page * pageSize >= total} onClick={() => onChange(page + 1)}>Próxima<ArrowRight className="h-3 w-3" aria-hidden="true" /></Button>
    </div>
  </nav>;
}
