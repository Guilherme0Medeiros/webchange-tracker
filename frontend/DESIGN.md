# Direção visual — WebChange Radar

O frontend representa um observatório digital: uma interface de trabalho precisa, com informação compacta, superfícies grafite e sinais de cor contidos. A organização de produtos como Linear orientou a densidade e a hierarquia; a linguagem industrial de Nothing OS orientou o contraste, a tipografia técnica e os detalhes pontilhados. A referência não foi copiada.

## Sistema visual

- Base monocromática: fundo, superfície e elevação usam três níveis de grafite. Divisórias finas substituem sombras.
- Branco quente nas ações principais. Vermelho coral identifica a marca, o item ativo e sinais que pedem atenção. Verde suave identifica estado ativo e conteúdo adicionado.
- Textos de apoio usam `muted`, com contraste legível; controles têm bordas próprias (`control`) mais visíveis que as divisórias decorativas.
- Segoe UI no texto, Bahnschrift nos títulos e fontes monoespaçadas nos contadores/metadados. São stacks locais com fallbacks, sem downloads ou dependências de fontes.
- Cantos discretos, ícones Lucide existentes e uma marca SVG própria. O pontilhado remete a instrumentos de observação sem reproduzir telas de outros produtos.

Os tokens estão em `src/app/globals.css` e são expostos pelo `tailwind.config.ts`. Alterações na configuração do Tailwind podem exigir reinício do servidor de desenvolvimento.

## Componentes e composição

| Componente | Uso |
| --- | --- |
| `AppShell` | Sidebar, navegação móvel, contexto na topbar, conta, logout e link para pular ao conteúdo |
| `Brand` / `RadarMark` | Identidade compartilhada pelo workspace e autenticação |
| `PageHeader` | Hierarquia entre contexto, título, descrição e ações |
| `StatusBadge` | Estados explícitos por texto e sinal de cor |
| `MetricCard` | Contadores reais, sem gráficos ou tendências inventadas; números grandes preservados em telas pequenas |
| `MonitorRow` | Nome, URL, estado, frequência e horários de cada monitoramento |
| `MonitorForm` | Campos existentes agrupados em página/frequência, foco e notificações |
| `ChangeComparison` | Resumo da alteração, dois painéis de trechos e versões completas |
| `Button`, `Card`, `Input`, feedback e paginação | Primitivos existentes ajustados ao mesmo sistema |
| `RefreshButton`, `MonitorSchedule`, `PasswordField` | Atualização, horários e controle de senha com estados e cores consistentes |

As telas mínimas redesenhadas são Painel, Novo monitoramento, Notificações e Comparar versões. A coerência visual também abrange detalhes e edição de monitoramento, login, cadastro e estados de erro/404.

## Comparação de versões

O diff recebe atenção principal: remoções e adições são separadas por painéis, sinais `−` e `+`, rótulos e contadores. Assim a interpretação não depende apenas de vermelho/verde. A numeração é local aos trechos, como explicitado no visor, e não representa posições da página original. O algoritmo e os dados fornecidos pela API foram preservados.

As versões completas permanecem disponíveis em um disclosure nativo, com quebra de texto e rolagem vertical para conteúdo extenso. Texto coletado é renderizado pelo React como texto, sem interpretação de HTML.

## Responsividade e acessibilidade

Sidebar fixa e topbar discreta em desktop; navegação compacta acima do conteúdo em mobile. Os painéis do diff se empilham em telas menores. Formulários e listas mantêm ações e metadados disponíveis.

Foram mantidos labels, fieldsets, feedback de erro, disabled/loading e paginação. Foram acrescentados `aria-current`, skip link e descrições associadas aos campos. Foco de teclado é visível e animações respeitam `prefers-reduced-motion`. O tema é escuro; não foi introduzido um seletor de tema.

## Escopo preservado

Não há novos endpoints, dependências, migrações ou mudanças nas regras do backend. Permanecem os contratos de API, sessão/CSRF, filtros, paginação, atualização por SWR, criação/edição de monitores, preferências de e-mail e leitura de notificações. Dados de demonstração são usados somente na inspeção visual isolada, sem entrar no código do produto.

## Validação

```powershell
cd frontend
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test -- --maxWorkers=1
npm.cmd run build
```

Os testes adicionais cobrem navegação contextual, logout, acesso ao conteúdo principal e apresentação fiel/segura do diff, incluindo adição ou remoção sem contrapartida e preservação das versões completas.

A inspeção no Chrome headless usa respostas simuladas para `/api/*` e um perfil temporário, sem acessar dados reais. São verificadas as quatro telas em 1440, 390 e 320 pixels, versões completas, detalhes do monitor e estados vazios. O build pode ser executado em uma cópia temporária do mesmo frontend para preservar uma sessão de desenvolvimento que esteja aberta.

Na entrega deste redesign, lint, typecheck, 34 testes e build de produção passaram. A cópia usada no build teve seu código-fonte comparado por hash com o frontend atual. Foram registradas 18 capturas sem overflow horizontal ou erros de execução. A inspeção também confirmou filtros, marcação de notificação como lida, envio nativo do formulário com POST simulado e skip link pelo teclado. A barra de ferramentas do Next em desenvolvimento foi excluída da captura e da ordem de foco da inspeção.

Nas combinações medidas, o texto de apoio teve contraste de 6,63:1 com a superfície, e o texto principal, 15,29:1 com o fundo. As bordas de controles tiveram 3,23:1 com a superfície e 3,48:1 com o fundo. Essas verificações básicas não substituem uma auditoria completa com tecnologias assistivas.
