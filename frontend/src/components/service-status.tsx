"use client";

import { useSyncExternalStore } from "react";
import { Radio } from "lucide-react";
import { connectionServerSnapshot, connectionSnapshot, subscribeConnection } from "@/lib/service-connection";

export function ServiceStatus() {
  const status = useSyncExternalStore(subscribeConnection, connectionSnapshot, connectionServerSnapshot);
  if (status !== "waiting") return null;
  return <aside role="status" aria-live="polite" className="fixed bottom-4 left-4 right-4 z-40 rounded-lg border border-signal/30 bg-surface p-4 shadow-xl sm:left-auto sm:w-[360px]">
    <div className="flex items-start gap-3"><Radio className="mt-0.5 h-4 w-4 shrink-0 animate-pulse text-signal" aria-hidden="true" /><div><p className="text-xs font-medium">Estamos preparando o Radar</p><p className="mt-1 text-xs leading-6 text-muted">Após um tempo sem uso, o serviço precisa iniciar novamente. Isso pode levar cerca de um minuto. Aguarde com esta página aberta.</p></div></div>
  </aside>;
}
