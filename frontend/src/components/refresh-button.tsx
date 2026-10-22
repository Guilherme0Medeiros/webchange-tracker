import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function RefreshButton({ refreshing, onClick }: { refreshing: boolean; onClick: () => void }) {
  return <div className="flex items-center gap-2"><Button type="button" size="sm" variant="ghost" onClick={onClick} disabled={refreshing}><RefreshCw aria-hidden="true" className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Atualizar</Button>{refreshing && <span className="sr-only" role="status">Atualizando...</span>}</div>;
}
