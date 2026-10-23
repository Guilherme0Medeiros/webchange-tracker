"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { ArrowRight, Bell, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { RadarMark } from "@/components/brand";
import { userError, mutate, type EmailStatus, type Monitor, type MonitorInput } from "@/lib/api";
import { invalidatePaths, useRadarQuery } from "@/lib/radar-query";
import { useDemoSession } from "@/components/demo-session";

export function MonitorForm({ monitor }: { monitor?: Monitor }) {
  const { isDemo } = useDemoSession();
  const router = useRouter();
  const { mutate: revalidate } = useSWRConfig();
  const [name, setName] = useState(monitor?.name ?? "");
  const [url, setUrl] = useState(monitor?.url ?? "");
  const [intervalMinutes, setIntervalMinutes] = useState(monitor?.intervalMinutes ?? 360);
  const [contentSelector, setContentSelector] = useState(monitor?.contentSelector ?? "");
  const [keywords, setKeywords] = useState(monitor?.keywords?.join("\n") ?? "");
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState(monitor?.emailAlertsEnabled ?? false);
  const emailStatus = useRadarQuery<EmailStatus>("/notifications/email-status");
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    const input: MonitorInput = { name, url, intervalMinutes,
      contentSelector: contentSelector.trim() || null,
      keywords: keywords.split(/[,\n]/).map(value => value.trim()).filter(Boolean),
      emailAlertsEnabled };
    try {
      const saved = await mutate<Monitor>(monitor ? `/monitors/${monitor.id}` : "/monitors", monitor ? "PUT" : "POST", input);
      await invalidatePaths(revalidate, ["/dashboard", "/monitors", ...(monitor ? [`/monitors/${monitor.id}`] : [])]);
      router.push(`/monitors/${saved.id}`);
    } catch (cause) { setError(userError(cause, "Não foi possível salvar o monitoramento.")); }
    finally { setBusy(false); }
  }
  return <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_248px]">
    <Card className="min-w-0 overflow-hidden"><form onSubmit={submit}>
      <div className="flex items-center justify-between gap-3 border-b border-border bg-background/30 px-5 py-4 sm:px-6"><p className="eyebrow">Configuração do monitoramento</p><span className="font-mono text-[9px] text-muted">* Obrigatório</span></div>
      <fieldset className="min-w-0 px-5 pb-6 pt-5 sm:px-6">
        <legend className="sr-only">Página e frequência</legend>
        <FormSection number="01" title="O que observar" description="Defina a página e o ritmo das verificações." />
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><label htmlFor="monitor-name" className="field-label">Nome<span aria-hidden="true" className="ml-1 text-signal">*</span></label><Input id="monitor-name" maxLength={120} required value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Novidades do produto" /></div>
          <div className="sm:col-span-2"><label htmlFor="monitor-url" className="field-label">URL pública<span aria-hidden="true" className="ml-1 text-signal">*</span></label><Input id="monitor-url" aria-describedby="url-hint" className="font-mono text-xs" type="url" required value={url} onChange={event => setUrl(event.target.value)} placeholder="https://exemplo.com/pagina" /><p id="url-hint" className="field-hint">Use o endereço de uma página HTML acessível publicamente.</p></div>
          <div className="sm:col-span-2"><label htmlFor="monitor-interval" className="field-label">Frequência</label><select id="monitor-interval" className="field-control" value={intervalMinutes} onChange={event => setIntervalMinutes(Number(event.target.value))}><option value={60}>A cada 1 hora</option><option value={360}>A cada 6 horas</option><option value={1440}>A cada 24 horas</option></select></div>
        </div>
      </fieldset>
      <fieldset className="min-w-0 border-t border-border px-5 py-6 sm:px-6">
        <legend className="sr-only">Área monitorada e palavras-chave</legend>
        <FormSection number="02" title="Ajuste o foco" description="Observe a página inteira ou apenas o conteúdo que importa." />
        <div className="mt-5 space-y-5"><div><label htmlFor="monitor-selector" className="field-label">Seletor CSS (opcional)</label><Input id="monitor-selector" aria-describedby="selector-hint" className="font-mono text-xs" maxLength={160} value={contentSelector} onChange={event => setContentSelector(event.target.value)} placeholder="main, .noticias ou #avisos" /><p id="selector-hint" className="field-hint">Deixe vazio para acompanhar todo o texto da página.</p></div>
          <div><label htmlFor="monitor-keywords" className="field-label">Palavras-chave para alertas (opcional)</label><textarea id="monitor-keywords" aria-describedby="keywords-hint" className="field-control min-h-24 resize-y" value={keywords} onChange={event => setKeywords(event.target.value)} placeholder="Uma expressão por linha ou separada por vírgula, até 10" /><p id="keywords-hint" className="field-hint">A mudança fica no histórico mesmo quando nenhuma palavra corresponde.</p></div>
        </div>
      </fieldset>
      <fieldset className="min-w-0 border-t border-border px-5 py-6 sm:px-6">
        <legend className="sr-only">Preferências de notificação</legend>
        <FormSection number="03" title="Receba o sinal" description="As mudanças ficam disponíveis nas notificações do Radar." />
        <label className="mt-5 flex items-center justify-between gap-4 rounded-md border border-border bg-background/50 p-4"><span className="flex items-center gap-3 text-xs"><Bell className="h-4 w-4 text-muted" aria-hidden="true" />Alertas por e-mail</span><input type="checkbox" disabled={isDemo} checked={emailAlertsEnabled} onChange={event => setEmailAlertsEnabled(event.target.checked)} /></label>
        {isDemo && <p className="field-hint">Na demonstração, os alertas ficam nas notificações internas. Crie uma conta para configurar e-mails.</p>}
        {!isDemo && emailStatus.data && !emailStatus.data.available && <p className="field-hint">O canal de e-mail está indisponível. Os alertas internos continuam disponíveis.</p>}
        {emailStatus.data?.available && !emailStatus.data.confirmed && <div className="mt-3 space-y-3"><p className="field-hint">Confirme o e-mail da conta antes de receber alertas.</p><Button type="button" size="sm" variant="outline" onClick={async () => { try { await mutate<void>("/notifications/request-email-confirmation", "POST"); setConfirmationSent(true); } catch (cause) { setError(userError(cause, "Falha ao solicitar confirmação.")); } }}>{confirmationSent ? "Mensagem solicitada" : "Enviar confirmação"}</Button></div>}
      </fieldset>
      <div className="space-y-4 border-t border-border bg-background/30 px-5 py-5 sm:px-6">
        {monitor && <p className="text-xs leading-6 text-muted">Alterar a URL ou o seletor inicia uma nova linha de base. O histórico anterior permanece disponível.</p>}
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-3"><Button type="submit" disabled={busy}>{busy ? "Salvando..." : monitor ? "Salvar alterações" : "Criar monitoramento"}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Button><Button type="button" variant="ghost" onClick={() => router.back()}>Cancelar</Button></div>
      </div>
    </form></Card>
    <aside aria-label="Como funciona o monitoramento" className="space-y-5 xl:sticky xl:top-20">
      <div className="rounded-lg border border-border p-5"><div className="instrument-grid mb-5 flex h-28 items-center justify-center border-b border-border"><RadarMark className="h-16 w-16 text-muted" /></div><p className="eyebrow">Antes de detectar, observar</p><h2 className="mt-3 text-base font-medium tracking-tight">Toda mudança precisa<br />de uma referência.</h2><p className="mt-3 text-xs leading-6 text-muted">A primeira leitura cria a linha de base. Nas próximas verificações, o Radar compara o texto e registra o que mudou.</p></div>
      <div className="flex gap-3 px-1 text-xs leading-6 text-muted"><ScanLine className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" /><p>Até três páginas por conta.<br />O histórico fica organizado em cada monitoramento.</p></div>
    </aside>
  </div>;
}

function FormSection({ number, title, description }: { number: string; title: string; description: string }) {
  return <div className="flex items-start gap-3"><span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border font-mono text-[10px] text-muted" aria-hidden="true">{number}</span><div><h2 className="text-[13px] font-medium">{title}</h2><p className="mt-1 text-xs leading-5 text-muted">{description}</p></div></div>;
}
