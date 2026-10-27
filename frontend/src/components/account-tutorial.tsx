"use client";

import { useEffect, useState } from "react";
import { CircleHelp } from "lucide-react";
import { GuidedTutorial } from "@/components/guided-tutorial";
import { Button } from "@/components/ui/button";

const steps = [
  { target: "new-monitor", title: "1. Escolha a página que quer acompanhar", text: "Clique em “Novo monitoramento”, dê um nome e cole a URL de uma página pública, como um edital ou uma página de notícias. Escolha verificações a cada 1, 6 ou 24 horas. Você pode acompanhar até três páginas." },
  { target: "new-monitor", title: "2. Defina o que importa", text: "No formulário, deixe o seletor CSS vazio para acompanhar todo o texto. Se quiser, escolha uma área da página ou palavras-chave para filtrar os alertas. O Radar lê HTML público; conteúdo que só aparece depois de executar JavaScript pode não ser detectado." },
  { target: "monitors", title: "3. Faça a primeira leitura", text: "Abra o monitoramento e clique em “Verificar agora” para salvar a primeira referência. As próximas leituras comparam o texto com ela. Você pode verificar cada página duas vezes a cada cinco minutos. As verificações automáticas também continuam funcionando, sem precisar deixar o site aberto." },
  { target: "notifications", title: "4. Configure seus alertas", text: "As mudanças aparecem em “Notificações”. Para receber e-mails também, solicite a confirmação do seu endereço pelo formulário do monitoramento, abra o link recebido e ative “Alertas por e-mail” nas páginas desejadas." },
  { target: "monitors", title: "5. Veja exatamente o que mudou", text: "Abra um monitoramento para consultar seu histórico. Quando houver uma alteração, abra os detalhes para comparar o texto anterior com o novo e identificar o que foi removido e adicionado. Pronto: escolha sua primeira página para começar." },
] as const;

export function AccountTutorial({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const key = `radar-account-tour:v1:${userId}`;
  useEffect(() => {
    try { setOpen(localStorage.getItem(key) !== "done"); }
    catch { setOpen(true); }
  }, [key]);
  function finish() {
    setOpen(false);
    try { localStorage.setItem(key, "done"); } catch { /* The guide also works without storage. */ }
  }
  return <>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3" data-tour="account-guide">
      <div><p className="text-xs font-medium">Suas páginas, acompanhadas de perto</p><p className="mt-1 text-[11px] leading-5 text-muted">Conheça o caminho para cadastrar uma página e receber seus primeiros alertas.</p></div>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}><CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />Como usar o Radar</Button>
    </div>
    {open && <GuidedTutorial steps={steps} onFinish={finish} />}
  </>;
}
