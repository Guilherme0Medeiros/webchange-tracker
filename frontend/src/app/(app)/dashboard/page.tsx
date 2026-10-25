"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, ArrowUpRight, CircleAlert, GitCompareArrows, Plus, Radar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, Loading, Pagination } from "@/components/feedback";
import { RefreshButton } from "@/components/refresh-button";
import { query, type Dashboard, type Monitor, type Page } from "@/lib/api";
import { useRadarQuery } from "@/lib/radar-query";
import { PageHeader } from "@/components/page-header";
import { MetricCard } from "@/components/metric-card";
import { MonitorRow } from "@/components/monitor-row";
import { DemoLab } from "@/components/demo-lab";
import { AccountTutorial } from "@/components/account-tutorial";
import { useAccount } from "@/components/demo-session";

const PAGE_SIZE = 10;
export default function DashboardPage() {
  const account = useAccount();
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const stats = useRadarQuery<Dashboard>("/dashboard");
  const monitors = useRadarQuery<Page<Monitor>>(`/monitors?${query({ page, pageSize: PAGE_SIZE, status: filter || undefined })}`);
  const error = stats.error || monitors.error;
  const loading = !stats.data || !monitors.data;
  const refreshing = stats.isValidating || monitors.isValidating;
  const refresh = () => { void Promise.all([stats.mutate(), monitors.mutate()]); };

  return <>
    <PageHeader eyebrow="Visão geral / observação contínua" title="Painel" description="Um ponto de observação para tudo que muda nas suas páginas." actions={<><RefreshButton refreshing={refreshing} onClick={refresh} /><Button asChild><Link href="/monitors/new" data-tour="new-monitor"><Plus className="h-3.5 w-3.5" aria-hidden="true" />Novo monitoramento</Link></Button></>} />
    <DemoLab />
    {account && !account.isDemo && <AccountTutorial userId={account.id} />}
    {error && <div className="mb-5"><ErrorState message={error.message} retry={refresh} /></div>}
    {loading ? (!error && <Loading />) : <>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border xl:grid-cols-4">
        <MetricCard label="Monitores ativos" value={stats.data?.activeMonitors ?? 0} description="Páginas em observação" icon={Radar} />
        <MetricCard label="Verificações" value={stats.data?.checks ?? 0} description="Execuções registradas" icon={Activity} />
        <MetricCard label="Alterações" value={stats.data?.changes ?? 0} description="Mudanças detectadas" icon={GitCompareArrows} />
        <MetricCard label="Falhas" value={stats.data?.failures ?? 0} description="Verificações com erro" icon={CircleAlert} alert />
      </div>
      <section data-tour="monitors" className="mt-10" aria-labelledby="monitors-heading"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><h2 id="monitors-heading" className="text-sm font-medium">Monitoramentos</h2><span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted">{monitors.data?.totalCount ?? 0}</span></div><label className="flex items-center gap-2 text-xs text-muted">Status<select className="field-control h-8 w-auto py-1 text-xs" value={filter} onChange={event => { setFilter(event.target.value); setPage(1); }}><option value="">Todos</option><option value="active">Ativos</option><option value="paused">Pausados</option></select></label></div>
      {!monitors.data?.items.length ? <EmptyState title="Nenhum monitoramento aqui" description={filter ? "Não há monitoramentos com este status." : "Cadastre sua primeira página para começar."} action={!filter && <Button asChild><Link href="/monitors/new">Criar monitoramento<ArrowUpRight className="h-3 w-3" aria-hidden="true" /></Link></Button>} /> : <Card className="overflow-hidden"><div className="hidden grid-cols-[minmax(0,1fr)_90px_170px_18px] gap-4 border-b border-border bg-background/40 px-5 py-3 lg:grid"><span className="eyebrow">Página / status</span><span className="eyebrow">Frequência</span><span className="eyebrow">Verificação</span><span /></div><div className="divide-y divide-border">{monitors.data.items.map(monitor => <MonitorRow key={monitor.id} monitor={monitor} />)}</div></Card>}
      <Pagination page={page} pageSize={PAGE_SIZE} total={monitors.data?.totalCount ?? 0} onChange={setPage} /></section>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted"><span>Atualização automática a cada 30 segundos com a aba visível.</span><span className="font-mono uppercase tracking-wider">Observar → detectar → comparar</span></div>
    </>}
  </>;
}
