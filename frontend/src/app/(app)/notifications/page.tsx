"use client";

import { useState } from "react";
import Link from "next/link";
import { useSWRConfig } from "swr";
import { ArrowUpRight, Check, GitCompareArrows, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, Loading, Pagination } from "@/components/feedback";
import { RefreshButton } from "@/components/refresh-button";
import { userError, mutate, query, type EmailStatus, type Notification, type Page } from "@/lib/api";
import { invalidatePaths, useRadarQuery } from "@/lib/radar-query";
import { cn, dateTime } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";

const PAGE_SIZE = 10;
export default function NotificationsPage() {
  const { mutate: revalidate } = useSWRConfig();
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState(false);
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState("");
  const list = useRadarQuery<Page<Notification>>(`/notifications?${query({ page, pageSize: PAGE_SIZE, unread: unread ? "true" : undefined })}`);
  const email = useRadarQuery<EmailStatus>("/notifications/email-status");
  const refresh = () => { setActionError(""); void list.mutate(); void email.mutate(); };

  async function markRead(id: string) {
    setBusyId(id); setActionError("");
    try { await mutate(`/notifications/${id}/read`, "PATCH"); await invalidatePaths(revalidate, ["/notifications"]); }
    catch (cause) { setActionError(userError(cause, "Não foi possível marcar como lida.")); }
    finally { setBusyId(""); }
  }
  return <>
    <PageHeader eyebrow="Central de sinais" title="Notificações" description="Mudanças detectadas, organizadas para a sua próxima análise." actions={<RefreshButton refreshing={list.isValidating} onClick={refresh} />} />
    {email.data && <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-4"><div className="flex items-center gap-3"><Mail className="h-4 w-4 text-muted" aria-hidden="true" /><span className="text-xs">Canal de e-mail</span><StatusBadge tone={email.data.available && email.data.confirmed ? "success" : "neutral"}>{!email.data.available ? "Indisponível" : !email.data.confirmed ? "Aguardando confirmação" : "Disponível"}</StatusBadge></div><div className="flex flex-wrap gap-4 font-mono text-[10px] text-muted">{email.data.pending > 0 && <span>{email.data.pending} pendente(s)</span>}{email.data.failed > 0 && <span className="text-danger">{email.data.failed} falha(s)</span>}</div></div>}
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><h2 className="text-sm font-medium">Caixa de entrada</h2>{list.data && <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted">{list.data.totalCount}</span>}</div><label className="flex cursor-pointer items-center gap-2 text-xs text-muted"><input type="checkbox" checked={unread} onChange={event => { setUnread(event.target.checked); setPage(1); }} />Apenas não lidas</label></div>
    {(actionError || list.error) && <div className="mb-5"><ErrorState message={actionError || list.error?.message || ""} retry={refresh} /></div>}
    {!list.data ? (!list.error && <Loading />) : !list.data.items.length ? <EmptyState title="Nenhuma notificação" description={unread ? "Todas as notificações estão lidas." : "Quando uma página mudar após a primeira leitura, você verá um aviso aqui."} /> : <Card className="overflow-hidden"><ul className="divide-y divide-border">{list.data.items.map(notification => <li key={notification.id} className={cn("flex flex-wrap items-center justify-between gap-5 border-l-2 px-4 py-6 sm:px-6", notification.readAt ? "border-l-transparent" : "border-l-signal bg-signal/[.025]")}>
      <div className="flex min-w-0 items-start gap-4"><span className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border", notification.readAt ? "border-border bg-background text-muted" : "border-signal/25 bg-signal/5 text-signal")}><GitCompareArrows className="h-4 w-4" aria-hidden="true" /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><h3 className="text-[13px] font-medium">Mudança detectada</h3><StatusBadge tone={notification.readAt ? "neutral" : "signal"}>{notification.readAt ? "Lida" : "Não lida"}</StatusBadge></div><p className="mt-2 font-mono text-[10px] text-muted">{dateTime(notification.createdAt)}</p><Link className="text-link mt-3 text-xs" href={`/changes/${notification.changeEventId}`}>Comparar versões<ArrowUpRight className="h-3 w-3" aria-hidden="true" /></Link></div></div>
      {!notification.readAt && <Button size="sm" variant="outline" disabled={busyId === notification.id} onClick={() => void markRead(notification.id)}><Check className="h-3 w-3" aria-hidden="true" />{busyId === notification.id ? "Salvando..." : "Marcar como lida"}</Button>}
    </li>)}</ul></Card>}
    <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.totalCount ?? 0} onChange={setPage} />
  </>;
}
