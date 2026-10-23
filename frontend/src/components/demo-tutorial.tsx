"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const steps = [
  { target: "demo-lab", title: "O que o Radar faz?", text: "Você escolhe uma página da internet. O Radar verifica o texto de tempos em tempos e avisa quando algo muda. Preparamos um exemplo para você conhecer esse caminho." },
  { target: "demo-test", title: "1. Simule uma mudança", text: "Depois deste guia, clique em “Simular mudança na página”. O botão altera o texto do exemplo automaticamente. Você não precisa editar a página nem esperar pela próxima verificação." },
  { target: "monitors", title: "2. Veja o que mudou", text: "Após a simulação, clique em “Ver o que mudou” no cartão acima. Você verá o texto antes e depois. Nesta lista, cada monitor representa uma página acompanhada; clique nele para ver seu histórico." },
  { target: "notifications", title: "3. Confira o aviso", text: "Quando uma mudança é detectada, um aviso aparece em “Notificações”. Clique nele para abrir os detalhes. Nesta demonstração, os avisos ficam apenas no sistema, sem enviar e-mails." },
  { target: "new-monitor", title: "Agora experimente outra página", text: "Em “Novo monitoramento”, cole o endereço de uma página pública e escolha a frequência. A primeira leitura salva o texto; as próximas procuram mudanças. Para começar agora, feche este guia e simule uma mudança no exemplo." },
];

export function DemoTutorial({ onFinish }: { onFinish: () => void }) {
  const [index, setIndex] = useState(0);
  const [position, setPosition] = useState<{ left: number; top: number; width: number; target: DOMRect; above: boolean }>();
  const panel = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const step = steps[index];

  useEffect(() => {
    previousFocus.current = document.activeElement as HTMLElement;
    return () => { if (previousFocus.current?.isConnected) previousFocus.current.focus({ preventScroll: true }); };
  }, []);

  useEffect(() => {
    const target = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    if (!target) return;
    target.scrollIntoView?.({ block: "center", behavior: "instant" });
    function update() {
      const rect = target!.getBoundingClientRect();
      const width = Math.min(336, window.innerWidth - 24);
      const height = panel.current?.offsetHeight || 270;
      const above = rect.bottom + height + 20 > window.innerHeight && rect.top > height + 20;
      const top = above ? rect.top - height - 12 : Math.min(rect.bottom + 12, window.innerHeight - height - 12);
      setPosition({ width, left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
        top: Math.max(12, top), target: rect, above });
    }
    update();
    const frame = requestAnimationFrame(() => { update(); panel.current?.focus({ preventScroll: true }); });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    if (panel.current) observer?.observe(panel.current);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); };
  }, [step]);

  useEffect(() => {
    function escape(event: KeyboardEvent) { if (event.key === "Escape") onFinish(); }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onFinish]);

  if (!position) return null;
  return <>
    <div aria-hidden="true" className="pointer-events-none fixed z-40 rounded-lg border border-signal/70 ring-4 ring-signal/10" style={{ left: position.target.left - 4, top: position.target.top - 4, width: position.target.width + 8, height: position.target.height + 8 }} />
    <div ref={panel} role="dialog" aria-modal="false" aria-labelledby="tutorial-title" aria-describedby="tutorial-description" tabIndex={-1}
      className="fixed z-50 max-h-[calc(100dvh-24px)] overflow-y-auto rounded-lg border border-control bg-surface p-5 shadow-2xl outline-none"
      style={{ left: position.left, top: position.top, width: position.width }}>
      <div className="mb-4 flex items-center justify-between gap-3"><span className="eyebrow text-signal">Guia rápido · {index + 1}/{steps.length}</span><Button size="icon" variant="ghost" className="-mr-2 -mt-2" onClick={onFinish} aria-label="Fechar tutorial"><X className="h-4 w-4" /></Button></div>
      <h2 id="tutorial-title" className="text-sm font-medium">{step.title}</h2><p id="tutorial-description" className="mt-2 text-xs leading-6 text-muted">{step.text}</p>
      <div className="mt-5 flex items-center justify-between gap-2"><Button size="sm" variant="ghost" onClick={onFinish}>Pular</Button><div className="flex gap-2">{index > 0 && <Button size="icon" variant="outline" aria-label="Passo anterior" onClick={() => setIndex(index - 1)}><ArrowLeft className="h-3.5 w-3.5" /></Button>}<Button size="sm" onClick={() => index === steps.length - 1 ? onFinish() : setIndex(index + 1)}>{index === steps.length - 1 ? "Explorar" : "Próximo"}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Button></div></div>
    </div>
  </>;
}
