"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { MonitorForm } from "@/components/monitor-form";
import { ErrorState, Loading } from "@/components/feedback";
import { userError, get, type Monitor } from "@/lib/api";
import Link from "next/link";

export default function EditMonitorPage() {
  const { id } = useParams<{ id: string }>();
  const [monitor, setMonitor] = useState<Monitor | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { get<Monitor>(`/monitors/${id}`).then(setMonitor).catch(cause => setError(userError(cause, "Não foi possível carregar o monitoramento."))); }, [id]);
  return <><PageHeader eyebrow="Ajustes de observação" title="Editar monitoramento" description="Refine a página, a frequência e os sinais que você quer acompanhar." />{error ? <ErrorState message={error} /> : !monitor ? <Loading /> : monitor.isDemoExample ? <p className="text-sm leading-7 text-muted">Este exemplo já está pronto para testar. <Link href="/monitors/new" className="text-link">Crie um monitor</Link> para acompanhar outra página.</p> : <MonitorForm monitor={monitor} />}</>;
}
