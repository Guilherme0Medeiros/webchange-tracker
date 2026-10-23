"use client";

import { useState } from "react";
import Link from "next/link";
import { useSWRConfig } from "swr";
import { ArrowUpRight, FileText, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useDemoSession } from "@/components/demo-session";
import { DemoTutorial } from "@/components/demo-tutorial";
import { mutate, userError, type Monitor, type Page } from "@/lib/api";
import { invalidatePaths, useRadarQuery } from "@/lib/radar-query";

export function DemoLab() {
  const { isDemo } = useDemoSession();
  return isDemo ? <DemoExample /> : null;
}

function DemoExample() {
  const { tutorialOpen, finishTutorial } = useDemoSession();
  const { data, error } = useRadarQuery<Page<Monitor>>("/monitors?pageSize=100");
  const { mutate: revalidate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [changeId, setChangeId] = useState<string>();
  const example = data?.items.find(item => item.isDemoExample && item.status === "active")
    ?? data?.items.find(item => item.isDemoExample);

  async function test() {
    if (!example) return;
    setBusy(true); setActionError("");
    try {
      const result = await mutate<{ changeId: string | null }>(`/demo/monitors/${example.id}/advance`, "POST");
      setChangeId(result.changeId ?? undefined);
      await invalidatePaths(revalidate, ["/dashboard", "/monitors", "/notifications", `/monitors/${example.id}`, `/monitors/${example.id}/checks`, `/monitors/${example.id}/changes`]);
    } catch (cause) { setActionError(userError(cause, "Não foi possível simular a mudança. Tente novamente.")); }
    finally { setBusy(false); }
  }
  return <>
    <Card className="mb-7 overflow-hidden" data-tour="demo-lab">
      <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="flex items-start gap-3"><div className="instrument-grid flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border"><FileText className="h-5 w-5 text-signal" aria-hidden="true" /></div><div><p className="eyebrow">Demonstração com uma página de exemplo</p><h2 className="mt-2 text-base font-medium">Teste como o Radar funciona</h2><p className="mt-2 max-w-xl text-xs leading-6 text-muted">Imagine que você está acompanhando um concurso. Clique em “Simular mudança na página” para prorrogar o prazo de inscrição do exemplo e ver o Radar detectar a nova data.</p></div></div>
        <div className="flex flex-wrap gap-2 lg:max-w-xs lg:justify-end">
          <Button size="sm" data-tour="demo-test" disabled={busy || !example || example.status !== "active"} onClick={() => void test()}><Sparkles className="h-3.5 w-3.5" aria-hidden="true" />{busy ? "Alterando e verificando..." : "Simular mudança na página"}</Button>
          {example && <Button size="sm" variant="outline" asChild><a href={example.url} target="_blank" rel="noopener noreferrer">Abrir página de exemplo<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></a></Button>}
        </div>
      </div>
      <div className="border-t border-border bg-background/40 px-5 py-3 text-[11px] leading-6 text-muted sm:px-6">
        {changeId ? <p role="status" className="flex flex-wrap items-center gap-x-3 text-success">Mudança detectada! Veja o texto anterior e o novo. Um aviso também aparece em Notificações.<Link href={`/changes/${changeId}`} className="inline-flex items-center gap-1 font-medium underline underline-offset-4">Ver o que mudou<ArrowUpRight className="h-3 w-3" aria-hidden="true" /></Link></p>
          : example ? example.status === "active" ? "Depois da simulação, clique em “Ver o que mudou” para comparar o antes e o depois. Os dados desta demonstração são fictícios." : "O exemplo está pausado. Abra o monitor na lista abaixo e clique em “Reativar” para continuar."
          : error ? "Não foi possível carregar o exemplo. Tente atualizar o painel." : data ? "Os exemplos foram excluídos. Clique em “Novo monitoramento” para acompanhar outra página." : "Preparando a página de exemplo..."}
        {actionError && <p role="alert" className="text-danger">{actionError}</p>}
      </div>
    </Card>
    {tutorialOpen && data && <DemoTutorial onFinish={finishTutorial} />}
  </>;
}
