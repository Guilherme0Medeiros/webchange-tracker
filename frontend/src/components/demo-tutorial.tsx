"use client";

import { GuidedTutorial } from "@/components/guided-tutorial";

const steps = [
  { target: "demo-lab", title: "O que o Radar faz?", text: "Você escolhe uma página da internet. O Radar verifica o texto de tempos em tempos e avisa quando algo muda. Preparamos um exemplo para você conhecer esse caminho." },
  { target: "demo-test", title: "1. Simule uma mudança", text: "Depois deste guia, clique em “Simular mudança na página”. O botão altera o texto do exemplo automaticamente. Você não precisa editar a página nem esperar pela próxima verificação." },
  { target: "monitors", title: "2. Veja o que mudou", text: "Após a simulação, clique em “Ver o que mudou” no cartão acima. Você verá o texto antes e depois. Nesta lista, cada monitor representa uma página acompanhada; clique nele para ver seu histórico." },
  { target: "notifications", title: "3. Confira o aviso", text: "Quando uma mudança é detectada, um aviso aparece em “Notificações”. Clique nele para abrir os detalhes. Nesta demonstração, os avisos ficam apenas no sistema, sem enviar e-mails." },
  { target: "new-monitor", title: "Agora experimente outra página", text: "Em “Novo monitoramento”, cole o endereço de uma página pública e escolha a frequência. A primeira leitura salva o texto; as próximas procuram mudanças. Para começar agora, feche este guia e simule uma mudança no exemplo." },
];

export function DemoTutorial({ onFinish }: { onFinish: () => void }) { return <GuidedTutorial steps={steps} onFinish={onFinish} />; }
