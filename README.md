# WebChange Radar

[![CI](https://github.com/Guilherme0Medeiros/webchange-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/Guilherme0Medeiros/webchange-tracker/actions/workflows/ci.yml)

Aplicação web para acompanhar alterações no texto de páginas públicas. O usuário cadastra uma URL, define a frequência de verificação e consulta o histórico de mudanças, com comparação entre versões e notificações internas ou por e-mail.

Um caso de uso é acompanhar a página de um concurso e identificar uma prorrogação no prazo de inscrição. O sistema também pode acompanhar comunicados, editais e páginas de novidades que disponibilizem seu conteúdo em HTML.

## Interface

### Painel e tutorial

Visão geral dos monitoramentos, indicadores e guia de uso da demonstração.

<img src="documentation/screenshots/painel.png" alt="Painel do WebChange Radar com indicadores, monitoramentos e tutorial guiado" width="900">

### Histórico do monitoramento

Verificações realizadas e alterações detectadas, com acesso à comparação entre versões.

<img src="documentation/screenshots/monitoramento.png" alt="Detalhes de um monitoramento com histórico de verificações e alterações detectadas" width="900">

### Novo monitoramento

Cadastro da página, frequência de verificação e filtros de conteúdo.

<img src="documentation/screenshots/novo-monitoramento.png" alt="Formulário de criação de monitoramento com URL, frequência e filtros opcionais" width="900">

## Sumário

- [Interface](#interface)
- [Funcionalidades](#funcionalidades)
- [Funcionamento](#funcionamento)
- [Arquitetura](#arquitetura)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Execução local](#execução-local)
- [Configuração](#configuração)
- [Modo de demonstração](#modo-de-demonstração)
- [API HTTP](#api-http)
- [Segurança e consistência](#segurança-e-consistência)
- [Alertas por e-mail](#alertas-por-e-mail)
- [Testes e integração contínua](#testes-e-integração-contínua)
- [Limitações e próximos passos](#limitações-e-próximos-passos)
- [Documentação complementar](#documentação-complementar)

## Funcionalidades

| Área | Comportamento |
| --- | --- |
| Autenticação | Cadastro, login e logout com ASP.NET Core Identity e sessão por cookie. |
| Monitoramentos | Criação, edição, exclusão, pausa e reativação; até três monitores por usuário. |
| Frequência | Verificações a cada uma, seis ou 24 horas. |
| Seleção de conteúdo | Monitoramento da página inteira ou de uma área definida por seletor CSS. |
| Palavras-chave | Filtro de alertas por até dez expressões. |
| Histórico | Consulta paginada de verificações, falhas e alterações, com filtros de período. |
| Comparação | Trechos removidos e adicionados, com acesso às versões completas do texto. |
| Notificações | Alertas internos com marcação de leitura; envio por e-mail quando configurado. |
| Painel | Contadores de monitores ativos, verificações, alterações e falhas. |
| Demonstração | Acesso sem cadastro, exemplos isolados e guia de uso. |

## Funcionamento

1. O usuário cadastra a URL pública e escolhe a frequência de acompanhamento.
2. O agendador solicita o processamento dos monitores com verificação vencida.
3. A API valida o destino, baixa o HTML e extrai o texto da página ou do seletor informado.
4. A primeira leitura bem-sucedida salva o texto de referência, chamado de **baseline**.
5. Nas leituras seguintes, o sistema compara o hash SHA-256 do texto normalizado com o da versão atual.
6. Se houver diferença, salva uma nova versão e registra a alteração. Caso o filtro de palavras-chave corresponda, cria uma notificação e, se habilitado, um pedido de envio de e-mail.

Texto normalizado idêntico não gera outra versão. Falhas de coleta ficam no histórico de verificações e não geram alertas de mudança. A interface atualiza os dados a cada 30 segundos com a aba visível e também oferece atualização manual.

### Regras de acompanhamento

- Alterar a URL ou o seletor CSS reinicia a referência para as próximas leituras e preserva o histórico anterior.
- Alterar somente a frequência reagenda a próxima verificação. Pausar remove o próximo horário; reativar agenda uma verificação imediata.
- Um seletor sem correspondência registra `selector_no_match`, sem substituir a referência por um texto vazio.
- Sem palavras-chave, qualquer mudança de texto gera alerta. Com palavras-chave, o **novo texto completo monitorado** deve conter pelo menos uma expressão, sem diferenciar maiúsculas de minúsculas. O termo pode estar em um trecho que não mudou.
- Mudanças que não correspondem às palavras-chave continuam aparecendo no histórico e na comparação.
- **Verificar agora** executa a leitura na própria solicitação, sem esperar o agendador. O limite é de duas solicitações por monitor em uma janela móvel de cinco minutos, protegido por transação no banco. Falhas de leitura também contam; `429` informa o tempo de espera em `Retry-After`. Se detectar mudança elegível para e-mail, tenta entregar esse alerta imediatamente; falhas de envio permanecem na outbox para nova tentativa pelo agendador.

## Arquitetura

A solução separa a interface web, a API e o agendamento. As filas de verificações e e-mails são persistidas no PostgreSQL; não há broker de mensagens separado.

```mermaid
flowchart LR
    Browser["Navegador"] -->|"HTTPS /api/*"| Web["Next.js · interface e proxy"]
    Web -->|"HTTPS"| Api["ASP.NET Core · API"]
    Scheduler["Agendador HTTP"] -->|"POST /internal/jobs/process-due"| Api
    Api --> Db[("PostgreSQL")]
    Api -->|"Coleta de HTML"| Pages["Páginas públicas"]
    Api -->|"Alertas e confirmação"| Email["Brevo HTTP, SMTP ou arquivos locais"]
```

| Camada | Tecnologias e responsabilidade |
| --- | --- |
| Interface | Next.js 15, React 19, TypeScript, Tailwind CSS e componentes baseados em shadcn/ui. SWR gerencia consultas e revalidação. |
| API | ASP.NET Core em .NET 10, Minimal APIs e módulos organizados por funcionalidade. |
| Persistência | PostgreSQL com Entity Framework Core, Npgsql e migrations versionadas. |
| Autenticação | ASP.NET Core Identity para usuários, senhas, tokens de confirmação e bloqueio de tentativas. |
| Extração | AngleSharp para interpretar HTML, aplicar seletores CSS e normalizar o texto. |
| Agendamento | `dev.ps1` executa uma chamada inicial e depois a cada hora no ambiente local. O workflow do GitHub também usa frequência horária. |

O navegador acessa a API pela origem do Next.js. O proxy encaminha `/api/*` para `API_ORIGIN`, mantendo o fluxo de sessão e CSRF na mesma origem.

### Persistência e processamento

As entidades principais são `ApplicationUser`, `Monitor`, `CheckRun`, `Snapshot`, `ChangeEvent`, `Notification` e `EmailOutbox`.

O processamento utiliza transações e bloqueios `FOR UPDATE SKIP LOCKED` para distribuir trabalhos concorrentes. Cada trabalho recebe uma **lease**, uma reserva temporária com token de posse. Uma reserva expirada pode ser retomada; o token é conferido antes de concluir a execução.

Uma mudança, sua nova versão e os alertas correspondentes são gravados na mesma transação. O envio de e-mail ocorre depois, a partir da outbox. Essa separação permite repetir entregas sem perder o registro da mudança quando o provedor falha.

## Estrutura do repositório

```text
backend/
  src/WebChangeRadar.Api/
    Configuration/       Configuração local e readiness de desenvolvimento
    Data/                Entidades, DbContext e migrations
    Features/            Auth, Monitors, Checks, Notifications e Demo
    Services/            Coleta, extração e detecção de mudanças
  tests/
    WebChangeRadar.UnitTests/
    WebChangeRadar.IntegrationTests/
frontend/
  src/app/               Rotas e páginas
  src/components/        Componentes de interface e tutorial
  src/lib/               Cliente HTTP e consultas com SWR
  scripts/               Inicialização HTTPS local
scripts/                 Supervisão dos processos de desenvolvimento
tests/dev/               Testes dos scripts e integração do ambiente
.github/workflows/       Integração contínua
```

## Execução local

### Pré-requisitos

O fluxo integrado é destinado a **Windows 11 com Windows PowerShell 5.1** e requer:

- SDK .NET 10.
- Node.js 22.19+ ou 24.6+, com npm.
- PostgreSQL acessível e bancos separados para desenvolvimento e testes.

Docker é opcional. O arquivo [docker-compose.yml](docker-compose.yml) fornece apenas o PostgreSQL, usando a imagem `postgres:17-alpine`; não inicia a API nem o frontend.

### Configuração inicial

Na raiz do repositório, copie o arquivo de exemplo **somente se `.env` ainda não existir**:

```powershell
Copy-Item .env.example .env
```

Edite `.env` e configure `ConnectionStrings__DefaultConnection`, `WEBCHANGE_TEST_CONNECTION` e `InternalJobs__Token`. Use um segredo aleatório para o token interno. O banco de testes deve ter nome diferente do banco de desenvolvimento.

Os bancos e o servidor PostgreSQL devem existir antes do setup. Se optar pelo Compose, configure também `POSTGRES_PASSWORD` e execute `docker compose up -d postgres`. O script de inicialização do banco de testes é executado na criação inicial do volume; não recria bancos em volumes existentes.

Prepare dependências e certificados, restaure a ferramenta do EF Core e aplique as migrations:

```powershell
.\setup-dev.ps1
dotnet tool restore
dotnet ef database update --project backend/src/WebChangeRadar.Api --startup-project backend/src/WebChangeRadar.Api
```

O setup instala dependências do frontend quando ausentes e prepara certificados HTTPS. Ele não sobrescreve `.env`, não cria bancos e não aplica migrations. Para reinstalar dependências a partir do lockfile, use `.\setup-dev.ps1 -InstallDependencies`.

### Iniciar e encerrar

```powershell
.\start-dev.ps1
```

O inicializador verifica ferramentas, portas, certificados, conexão ao banco e migrations; depois inicia API, frontend e agendador. Aguarde **AMBIENTE PRONTO**. O comando ativa o processamento normal dos monitores existentes.

| Serviço | Endereço padrão |
| --- | --- |
| Interface | https://localhost:3000 |
| Liveness da API | https://localhost:7010/health |
| Readiness de desenvolvimento | https://localhost:7010/health/ready |

O perfil `https` também abre a API em `http://localhost:5010`; a interface usa o destino HTTPS. Para encerrar os processos iniciados pela sessão, pressione **Ctrl+C** no terminal do inicializador.

O início diário não reinstala dependências nem aplica migrations. As URLs são derivadas do perfil da API, e o frontend recebe a origem correspondente. Use `-FrontendPort 3001` para uma troca intencional de porta e ajuste os links de e-mail se necessário. Para problemas de certificados, portas ou execução de scripts, consulte [DEVELOPMENT.md](DEVELOPMENT.md).

### Execução separada

Depois da configuração inicial, os componentes podem ser iniciados em três terminais:

```powershell
# Terminal 1 — raiz do repositório
dotnet run --project backend/src/WebChangeRadar.Api --launch-profile https

# Terminal 2 — diretório frontend
npm.cmd run dev

# Terminal 3 — raiz do repositório
.\dev.ps1
```

Para uma única rodada do agendador, use `.\dev.ps1 -Once`. Encerre os componentes separados antes de usar o inicializador integrado.

O launcher `npm run dev` e os scripts integrados são específicos para Windows. Em Linux/macOS, a execução manual exige preparar a confiança TLS e chamar o Next diretamente com certificado e chave explícitos; o fluxo integrado não oferece suporte a essas plataformas.

## Configuração

O arquivo [.env.example](.env.example) documenta os valores esperados, sem credenciais reais. A API carrega `.env` somente em `Development`, sem substituir configurações já presentes. Em outros ambientes, forneça os valores pela configuração da hospedagem.

| Variável | Uso |
| --- | --- |
| `ConnectionStrings__DefaultConnection` | Conexão PostgreSQL da aplicação. Obrigatória. |
| `InternalJobs__Token` | Segredo Bearer do endpoint de processamento. Necessário para o agendador. |
| `WEBCHANGE_TEST_CONNECTION` | Conexão de um banco distinto, com permissão para criar e remover esquemas de teste. |
| `API_ORIGIN` | Destino HTTPS do proxy Next.js; padrão `https://localhost:7010`. O inicializador integrado define o valor no subprocesso do frontend. |
| `DevelopmentCheckIntervalMinutes` | Intervalo de 1 a 59 minutos para acelerar verificações apenas em desenvolvimento. Não altera a frequência salva. |
| Limite manual | Fixo: duas solicitações por monitor a cada cinco minutos, inclusive em desenvolvimento. A configuração antiga `ManualCheckCooldownMinutes` não é mais utilizada. |
| `Email__Mode` | `Brevo` para API HTTP, `File` para testes locais ou `Smtp` para SMTP. E-mail é opcional. |
| `Email__BrevoApiKey` | Chave da API do Brevo, obrigatória no modo `Brevo`. Exclusiva do backend. |
| `Email__FromName` | Nome do remetente no Brevo. Padrão: `WebChange Radar`. |
| `Email__PublicBaseUrl` | Origem HTTPS da interface, usada nos links de confirmação e alteração. |
| `Email__FileDirectory` | Diretório das mensagens no modo `File`, disponível somente em desenvolvimento. |
| `Email__From` | Endereço remetente. No Brevo, precisa estar cadastrado e verificado. |
| `Email__Host`, `Email__Port` | Servidor e porta SMTP. Porta padrão: 587. |
| `Email__Username`, `Email__Password` | Credenciais do servidor SMTP. |
| `POSTGRES_PASSWORD`, `POSTGRES_PORT` | Configuração do Compose opcional; não substitui a connection string da API. |

Não versione `.env`, senhas, tokens ou chaves privadas de certificados.

## Modo de demonstração

Na tela de login, **Explorar demonstração** inicia uma sessão de visitante sem solicitar e-mail ou senha. Cada visitante recebe exemplos próprios, isolados das demais contas.

O exemplo principal representa um concurso fictício. O histórico inicial já contém uma prorrogação de prazo. Ao clicar em **Simular mudança na página**, o prazo é prorrogado em mais cinco dias e o conteúdo passa pelo mesmo extrator e detector utilizados pelos outros monitores. **Ver o que mudou** abre a comparação entre as datas anterior e nova.

O histórico inicial é preparado para demonstração; as mudanças solicitadas pelo botão são processadas na hora, sem depender do agendador. O guia de cinco passos pode ser pulado, fechado com Escape e reaberto em **Rever tutorial**.

| Regra | Comportamento |
| --- | --- |
| Duração | Até duas horas, sem renovação automática. |
| Monitoramentos | Limite de três, incluindo dois exemplos iniciais. Excluir um exemplo libera sua vaga. |
| E-mails | Bloqueados no servidor e na interface; notificações internas permanecem disponíveis. |
| Simulações | Intervalo mínimo de dez segundos, sem trabalho pendente ou em andamento; revisão máxima 20 por exemplo. |
| Entrada | Até cinco chamadas por hora/IP e no máximo cem sessões de demonstração armazenadas. |
| Limpeza | Remove sessões expiradas e seus dados ao iniciar a API, a cada quinze minutos enquanto ela está ativa e antes de criar outra demonstração. |

A autorização rejeita sessões expiradas mesmo antes da limpeza. Solicitar entrada novamente reutiliza a sessão válida e não substitui uma conta normal autenticada. Exemplos têm conteúdo fixado pelo sistema; um monitor com URL própria utiliza a coleta pública normal e suas restrições.

## API HTTP

As rotas de dados exigem sessão e respeitam a propriedade dos recursos. As escritas feitas pelo cliente exigem CSRF: obtenha `requestToken` em `GET /api/auth/csrf` e envie-o no cabeçalho `X-CSRF-TOKEN`. Obtenha um novo token após login, cadastro ou logout.

### Rotas principais

| Método | Rota | Finalidade |
| --- | --- | --- |
| `GET` | `/api/auth/csrf` | Emitir token CSRF. |
| `POST` | `/api/auth/register`, `/api/auth/login` | Cadastrar e autenticar. Não exigem sessão prévia, mas exigem CSRF. |
| `POST` | `/api/auth/logout` | Encerrar a sessão. |
| `GET` | `/api/auth/me` | Consultar o usuário e a condição de demonstração da sessão. |
| `GET`, `POST` | `/api/monitors` | Listar e criar monitores. |
| `GET`, `PUT`, `DELETE` | `/api/monitors/{id}` | Consultar, editar e excluir um monitor. |
| `PATCH` | `/api/monitors/{id}/status` | Pausar ou reativar com `status: paused` ou `active`. |
| `POST` | `/api/monitors/{id}/checks` | Executar verificação manual; retorna `202 Accepted` com o estado atual (`success`, `failed`, `stale` ou trabalho ainda em processamento). |
| `GET` | `/api/monitors/{id}/checks` | Consultar verificações. |
| `GET` | `/api/monitors/{id}/changes` | Consultar alterações. |
| `GET` | `/api/changes/{id}` | Obter versões anterior/nova e trechos removidos/adicionados. |
| `GET` | `/api/dashboard` | Obter contadores do painel. |
| `GET` | `/api/notifications` | Listar notificações. |
| `PATCH` | `/api/notifications/{id}/read` | Marcar notificação como lida. |
| `GET` | `/api/notifications/email-status` | Consultar disponibilidade, confirmação e contagens de e-mails pendentes/falhos. |
| `POST` | `/api/notifications/request-email-confirmation` | Solicitar confirmação de endereço. |
| `GET` | `/api/notifications/confirm-email` | Validar o link de confirmação com `userId` e `token`, sem exigir sessão. |

A criação e a edição de monitores recebem os campos abaixo. A edição dos exemplos de demonstração é bloqueada; eles podem ser pausados, reativados ou excluídos.

```json
{
  "name": "Comunicados do concurso",
  "url": "https://example.com/concursos",
  "intervalMinutes": 60,
  "contentSelector": "main",
  "keywords": ["prorrogado", "retificação"],
  "emailAlertsEnabled": false
}
```

O endereço acima ilustra o contrato. Para validar coleta real, use uma página HTML pública sob seu controle. `contentSelector`, `keywords` e `emailAlertsEnabled` são opcionais. Os intervalos aceitos são `60`, `360` e `1440` minutos; cada palavra-chave deve ter até 60 caracteres.

As listagens paginadas retornam `items`, `page`, `pageSize` e `totalCount`. A listagem de monitores aceita `status`; os históricos aceitam `from` e `to` em UTC, e verificações também aceitam `result`. Notificações aceitam o filtro `unread`. O tamanho de página deve estar entre 1 e 100, com padrão 20. Erros da API usam o formato Problem Details, com mensagens de validação quando aplicável.

### Demonstração e operação

| Método | Rota | Proteção e comportamento |
| --- | --- | --- |
| `POST` | `/api/auth/demo` | CSRF e limite de requisições; inicia ou reutiliza uma sessão. |
| `GET` | `/api/demo/pages/{id}` | Somente o proprietário autenticado do exemplo. Retorna HTML. |
| `POST` | `/api/demo/monitors/{id}/advance` | Sessão de demonstração proprietária e CSRF; simula uma mudança. |
| `POST` | `/internal/jobs/process-due` | Segredo em `Authorization: Bearer <token>`; agenda e processa até dez verificações e depois até dez entregas de e-mail por chamada. |
| `GET` | `/health` | Liveness da API; não valida o banco. |
| `GET` | `/health/ready` | Banco e migrations; em produção omite a identificação de sessão local. |
| `GET` | `/internal/jobs/health` | Readiness autenticada do agendador, sem processar trabalhos; somente em `Development`. |

O documento OpenAPI fica disponível em `/openapi/v1.json` somente em desenvolvimento.

## Segurança e consistência

- **Sessões:** cookies `Secure`, `HttpOnly` e `SameSite=Strict`, com prefixo `__Host-`. Senhas são gerenciadas pelo Identity; tentativas incorretas podem bloquear temporariamente a conta. Login e cadastro têm limite de dez requisições por minuto/IP.
- **Autorização:** consultas e ações são filtradas pelo proprietário. DTOs definem os contratos HTTP, sem expor diretamente as entidades de persistência.
- **CSRF:** cabeçalho e cookie antiforgery protegem as operações de escrita da interface.
- **SSRF:** a coleta bloqueia endereços privados e locais, valida DNS e redirecionamentos e conecta o socket somente a IPs aprovados. Não existe liberação geral de `localhost` para a demonstração.
- **Limites de coleta:** resposta de até 512 KiB, até cinco redirecionamentos e dez segundos para a cadeia de requisições. Somente respostas HTML/XHTML são aceitas.
- **Concorrência:** o limite de três monitores é verificado sob bloqueio da linha do usuário. Trabalhos e entregas usam reservas temporárias, e a outbox possui uma chave única por alteração.
- **Conteúdo coletado:** as versões são exibidas como texto pelo React, sem interpretar o HTML da página monitorada.

Em produção, as chaves de Data Protection são persistidas na tabela `DataProtectionKeys` do PostgreSQL, com nome de aplicação estável, para preservar sessões e tokens entre reinícios. O desenvolvimento mantém o armazenamento local. Consulte [DEVELOPMENT.md](DEVELOPMENT.md#api-no-render) para implantação e proteção do acesso às chaves.

## Alertas por e-mail

O envio está implementado pela API HTTPS do Brevo, por SMTP com TLS e por arquivos locais para desenvolvimento. Sem configuração, a aplicação continua funcionando com notificações internas.

Uma entrega requer opt-in no monitor, e-mail confirmado da conta e correspondência no filtro de palavras-chave. Baselines e falhas de coleta não geram e-mail. A outbox permite até cinco tentativas, com backoff e recuperação de reservas expiradas. Falhas de entrega não removem a notificação interna.

A chave única evita pedidos lógicos duplicados por alteração. Entretanto, uma interrupção entre a aceitação pelo provedor e a gravação de sucesso pode causar uma nova entrega: não há garantia de envio exatamente uma vez. A aceitação pelo Brevo também não garante entrega na caixa de entrada; consulte os logs transacionais do provedor para rejeições e bounces.

Para usar o Brevo:

1. Crie uma conta no Brevo, habilite o envio transacional e cadastre/verifique seu remetente. Autentique o domínio quando aplicável, conforme as orientações do provedor.
2. Gere uma **chave de API**, diferente da chave SMTP, e preencha o bloco abaixo no `.env` da raiz. Não use prefixo `NEXT_PUBLIC_` para a chave.
3. Reinicie `start-dev.ps1`. No deploy, cadastre essas mesmas variáveis no serviço da API e use a URL pública do frontend.
4. Entre com uma conta comum, solicite a confirmação na área de notificações e abra o link recebido. Ative os alertas por e-mail no monitor desejado.
5. Após uma mudança detectada, o processamento de jobs envia o alerta pela fila. Localmente, o inicializador já executa esse processamento; em produção, o agendamento ainda precisa ser configurado.

```dotenv
Email__Mode=Brevo
Email__BrevoApiKey=replace-with-your-api-key
Email__From=your-verified-sender@example.com
Email__FromName=WebChange Radar
Email__PublicBaseUrl=https://localhost:3000
```

Ative somente um bloco de modo de e-mail. `Email__PublicBaseUrl` deve ser a origem HTTPS da interface, sem caminho adicional; os links passam pelo proxy `/api` do frontend. As sessões de demonstração continuam sem envio de e-mails.

A integração usa `POST https://api.brevo.com/v3/smtp/email`, com timeout de 10 segundos, sem redirecionamentos nem repetição automática no transporte. Erros do provedor são tratados pelo fluxo existente: confirmação retorna indisponibilidade e alertas entram nas tentativas da outbox. Credenciais e corpo de erro do provedor não são registrados.

Referência: [envio transacional na API do Brevo](https://developers.brevo.com/reference/send-transac-email). Os testes usam um transporte HTTP controlado; a validação com entrega real depende das suas credenciais e da liberação do remetente no provedor.

### Teste local sem envio externo

Acrescente ao `.env` e reinicie a API em desenvolvimento:

```dotenv
Email__Mode=File
Email__FileDirectory=.local-emails
Email__PublicBaseUrl=https://localhost:3000
```

Entre com uma conta normal, solicite **Enviar confirmação** no formulário de monitor e abra o link salvo no arquivo de e-mail. O diretório é relativo ao diretório de execução da API, salvo quando informado como caminho absoluto.

Depois, habilite os alertas, crie a leitura inicial de uma página pública sob seu controle, altere seu texto e execute uma rodada do agendador. A nova mensagem será gravada no diretório configurado. Os arquivos podem conter dados da conta e estão ignorados pelo Git.

Para SMTP, configure `Email__Mode=Smtp` e as variáveis `Email__*` descritas anteriormente. A disponibilidade do canal depende dessas configurações e do acesso ao servidor de envio.

## Testes e integração contínua

### Backend

Na raiz do repositório:

```powershell
dotnet restore WebChangeRadar.slnx
dotnet build WebChangeRadar.slnx --configuration Release --no-restore
dotnet test backend/tests/WebChangeRadar.UnitTests/WebChangeRadar.UnitTests.csproj --configuration Release --no-build
dotnet test backend/tests/WebChangeRadar.IntegrationTests/WebChangeRadar.IntegrationTests.csproj --configuration Release --no-build
```

Os testes unitários cobrem regras, coleta, extração, comparação e envio. Os testes de integração usam `WebApplicationFactory` e PostgreSQL real, incluindo autenticação, propriedade de recursos, migrations, processamento, outbox e isolamento/expiração de demonstrações.

Cada fixture cria e remove um esquema isolado no banco indicado por `WEBCHANGE_TEST_CONNECTION`. A ausência de uma conexão válida faz os testes de integração falharem. Sites públicos, SMTP real e a API externa do Brevo não são exercitados pela suíte; esses serviços usam substitutos controlados.

Se a API em execução bloquear os arquivos de compilação no Windows, use uma saída separada:

```powershell
dotnet test WebChangeRadar.slnx --no-restore -p:OutputPath=bin/Audit/ -p:UseAppHost=false
```

### Frontend

No diretório `frontend`:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

A suíte usa Vitest e Testing Library para verificar o cliente HTTP, consultas, formulários de autenticação, navegação, comparação e interação com a demonstração e o tutorial.

### Ambiente e CI

Os scripts de desenvolvimento têm testes Pester 3.4/4.x e um teste integrado opcional. Consulte [DEVELOPMENT.md](DEVELOPMENT.md) para requisitos, isolamento e procedimentos.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests/dev/Run-Tests.ps1
dotnet run --project tests/dev/IntegrationProbe
```

O workflow [CI](.github/workflows/ci.yml) executa em pushes para `main` e pull requests destinados a `main`. Os jobs de backend e frontend verificam build/testes e, no frontend, lint e tipos. O backend utiliza PostgreSQL temporário no job. Relatórios TRX e JUnit são publicados como artefatos, inclusive quando há falhas. Os testes dos scripts Windows não fazem parte dos jobs Linux.

## Limitações e próximos passos

| Situação atual | Consequência |
| --- | --- |
| Coleta de HTML sem navegador | Conteúdo carregado apenas por JavaScript, páginas autenticadas e mudanças visuais não são acompanhados. |
| Comparação por bloco de linhas | O diff remove o início e o fim iguais e mostra o bloco intermediário; mudanças distantes podem incluir linhas que permaneceram iguais. |
| Agendamento externo | O workflow de GitHub Actions aciona verificações, entregas pendentes e limpeza das demonstrações uma vez por hora quando publicado e habilitado. Pode sofrer atrasos; verificações manuais executam diretamente. Consulte DEVELOPMENT.md. |
| Histórico sem retenção automática geral | Dados de contas normais crescem com o uso. A limpeza automática atual é específica das sessões de demonstração. |
| Configuração de e-mail opcional | Brevo HTTP e SMTP implementados; a validação de entrega real depende das credenciais do provedor. |
| Operação em produção pendente | Docker, Blueprint do Render, chaves persistentes, readiness, proxy Vercel e agendamento estão preparados; faltam publicação, configuração nos painéis, teste dos fluxos online e procedimentos de backup/rollback. |

O deploy ainda não foi concluído. A configuração precisa preservar o proxy de mesma origem e o HTTPS, aplicar migrations de forma controlada e revisar os avisos de segurança das dependências antes da publicação. Autenticação OIDC do endpoint interno não está implementada; atualmente ele exige o segredo Bearer.

## Documentação complementar

- [DEVELOPMENT.md](DEVELOPMENT.md): preparação e diagnóstico do ambiente local, certificados, supervisão de processos e testes dos scripts.
- [frontend/DESIGN.md](frontend/DESIGN.md): direção visual, componentes, responsividade e acessibilidade da interface.
- [.env.example](.env.example): referência de configuração local.
- [.github/workflows/ci.yml](.github/workflows/ci.yml): comandos e ambiente da integração contínua.
