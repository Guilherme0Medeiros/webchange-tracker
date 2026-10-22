# WebChange Radar

[![CI](https://github.com/Guilherme0Medeiros/webchange-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/Guilherme0Medeiros/webchange-tracker/actions/workflows/ci.yml)

Aplicação para acompanhar alterações no texto de páginas públicas, com histórico, comparação e alertas internos ou por e-mail. Usa ASP.NET Core em .NET 10, PostgreSQL, Entity Framework Core e Next.js. O escopo atual está em [docs/V1.md](docs/V1.md); [docs/MVP.md](docs/MVP.md) registra as decisões do MVP.

## Estrutura

- `backend/src/WebChangeRadar.Api`: API e módulos por funcionalidade.
- `backend/tests/WebChangeRadar.UnitTests`: testes unitários das regras de negócio.
- `backend/tests/WebChangeRadar.IntegrationTests`: testes HTTP com `WebApplicationFactory`.
- `frontend`: interface Next.js, TypeScript, Tailwind CSS e componentes shadcn/ui.
- `docs/PROGRESS.md`: progresso da implementação.

## Executando localmente

O inicializador integrado requer **Windows 11, Windows PowerShell 5.1, SDK .NET 10, Node.js 22.19+ ou 24.6+ com npm e PostgreSQL local**. Não precisa de Docker nem de administrador no uso diário. Os scripts resolvem os caminhos pelo próprio arquivo, inclusive quando chamados de outro diretório.

### Primeira configuração

Copie `.env.example` para `.env`, sem versionar seus valores. Configure `ConnectionStrings__DefaultConnection` e `InternalJobs__Token`. Para os testes de banco, configure também `WEBCHANGE_TEST_CONNECTION` com um **banco diferente** do desenvolvimento. O PostgreSQL e os bancos devem existir; o setup não inicia outro servidor nem cria ou recria bancos. A API carrega `.env` apenas em `Development`, preservando a prioridade da configuração existente e das variáveis de ambiente. O scheduler lê o mesmo token do ambiente ou do arquivo.

```powershell
.\setup-dev.ps1
```

O setup verifica ferramentas, instala dependências com `npm ci` se estiverem ausentes e prepara HTTPS. Use `-InstallDependencies` para reinstalar explicitamente a partir do lockfile. Não sobrescreve `.env` e não aplica migrations. Na primeira configuração do banco, aplique-as conscientemente:

```powershell
dotnet tool restore
dotnet ef database update --project backend/src/WebChangeRadar.Api --startup-project backend/src/WebChangeRadar.Api
```

O setup reutiliza o certificado de desenvolvimento do .NET e solicita sua confiança no Windows quando necessário. Exporta o par PEM para `%LOCALAPPDATA%\WebChangeRadar\https`, em uma pasta com ACL restrita ao usuário, **fora do repositório**. O Next usa esse certificado explicitamente, sem download de mkcert, sem geração a cada execução e sem fallback para HTTP. Reexecute o setup após expiração/remoção do certificado. Não use `dotnet dev-certs https --clean` como preparação habitual.

Se a política padrão do PowerShell bloquear scripts, abra uma sessão apenas para este uso (sem alterar a política permanente do Windows):

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass
```

Dentro dessa sessão, os comandos `setup-dev.ps1` e `start-dev.ps1` funcionam normalmente. Uma política definida pela organização precisa ser tratada com seu administrador.

### Iniciar o ambiente

```powershell
.\start-dev.ps1
```

O script verifica dependências, configuração, portas, certificados e acesso real ao PostgreSQL com as migrations existentes. Compila a API e executa um preflight somente de leitura; **não aplica migrations nem reinstala dependências**. Em seguida, aguarda a API, verifica a página HTTPS e o proxy do frontend e inicia o `dev.ps1` existente. Só anuncia **AMBIENTE PRONTO** após autenticar o scheduler. O agendamento continua imediato e a cada minuto, sequencialmente, pulando disparos intermediários se uma execução demorar. Esse comando ativa o processamento normal dos monitores de desenvolvimento.

| Serviço | Endereço padrão |
| --- | --- |
| Frontend | https://localhost:3000 |
| API HTTPS | https://localhost:7010 |
| API HTTP do perfil existente | http://localhost:5010 |
| Liveness da API | https://localhost:7010/health |
| Readiness de desenvolvimento | https://localhost:7010/health/ready |

As URLs da API vêm de `Properties/launchSettings.json`, perfil `https`; as portas são verificadas antes de iniciar. Uma porta ocupada gera erro, com PID quando disponível; o script não mata outros programas nem aceita qualquer serviço já existente. O Next recebe uma porta explícita e nunca deve escolher 3001 automaticamente. Para uma alteração intencional, use `-FrontendPort 3001`; ajuste também `Email__PublicBaseUrl` se utilizar links de e-mail. `-TimeoutSeconds 180` amplia o limite por etapa (padrão: 120 s).

O navegador chama `/api/*` na origem do Next, que encaminha para a API HTTPS. `API_ORIGIN` é definido no subprocesso do frontend a partir do perfil. O launcher do frontend aplica `NODE_OPTIONS=--use-system-ca` somente ao Next e seus workers, preservando as opções adicionais do terminal. Não é necessário digitar `$env:`. `TRUST_STORES=system` é uma opção do mkcert e não participa deste fluxo; Java/NSS não são modificados. Não são usados `NODE_TLS_REJECT_UNAUTHORIZED=0` nem callbacks que ignorem certificados.

### Encerrar

```text
Ctrl+C
```

A saída contínua identifica `[API]`, `[WEB]` e `[JOBS]`, preserva os erros e oculta os segredos conhecidos. Os logs ficam no terminal, sem arquivos persistentes. Falha na inicialização ou saída inesperada de qualquer componente encerra a sessão inteira. Um Windows Job Object possui apenas as árvores iniciadas pela sessão; seu fechamento termina os descendentes mesmo se um processo intermediário já tiver saído. Não há encerramento global de `node.exe` ou `dotnet.exe`. Travas por repositório impedem dois inicializadores ou schedulers simultâneos.

O encerramento pelo Job Object é uma terminação controlada do grupo, sem promessa de drenagem das requisições em andamento. Transações incompletas são revertidas pelo PostgreSQL; leases da fila preservam o mecanismo de recuperação existente. Detalhes, decisões e limitações estão em [DEVELOPMENT.md](DEVELOPMENT.md).

### Iniciar cada serviço separadamente

Após o mesmo setup, continuam disponíveis:

```powershell
# Terminal 1, na raiz
dotnet run --project backend/src/WebChangeRadar.Api --launch-profile https

# Terminal 2
cd frontend
npm.cmd run dev

# Terminal 3, na raiz
.\dev.ps1
# Ou uma única chamada de processamento: .\dev.ps1 -Once
```

O `npm run dev` usa o mesmo launcher HTTPS, valida a confiança da API antes de iniciar e preserva `API_ORIGIN` quando fornecido. O scheduler separado mantém seus avisos recuperáveis; na sessão integrada, `-FailOnError` transforma falhas de comunicação/processamento em encerramento visível. `Ctrl+C` em cada terminal separado encerra somente o respectivo serviço. Encerre-os antes de usar o inicializador integrado.

### Configuração e solução de problemas

| Situação | Ação |
| --- | --- |
| PostgreSQL indisponível | Inicie seu serviço PostgreSQL existente e confira a conexão em `.env`. O preflight valida conexão/autenticação e migrations, sem alterar dados. |
| Migrations pendentes | Revise e aplique `dotnet ef database update` manualmente. |
| Porta 3000, 7010 ou 5010 ocupada | Encerre a instância correspondente ou ajuste explicitamente a configuração. |
| Certificado ausente, expirado ou não confiável | Execute `.\setup-dev.ps1`; aceite a confiança local e reinicie o navegador se necessário. |
| Node não reconhece `--use-system-ca` | Instale Node 22.19+ ou 24.6+. Não desative TLS. |
| Dependências do frontend ausentes | Execute `.\setup-dev.ps1 -InstallDependencies` ou `npm.cmd ci` em `frontend`. |
| Scheduler não autentica | Confira `InternalJobs__Token`; variáveis do processo e configurações locais podem ter prioridade sobre `.env`. Nenhum valor é exibido. |
| Outra sessão/scheduler ativo | Encerre a outra execução. Arquivos de trava vazios podem permanecer em `%TEMP%`; sua existência não significa que a trava esteja ocupada. |
| Timeout ou processo encerra | Leia as linhas do serviço antes do erro. Resolva a causa; não há reinício infinito. |

Além das duas variáveis obrigatórias, `DevelopmentCheckIntervalMinutes=2` permite intervalos de 1 a 59 minutos apenas em `Development`, mantendo o agendamento normal salvo. Remova a variável e reinicie para voltar aos intervalos normais. `ManualCheckCooldownMinutes=0` permite solicitações manuais consecutivas somente em desenvolvimento. As opções `Email__*` são opcionais e estão descritas adiante; não é necessário SMTP para iniciar. `POSTGRES_*` serve ao Docker Compose opcional e não substitui a connection string da API.

### Testes dos scripts e integração real

Os testes usam o Pester 3.4 fornecido pelo Windows PowerShell ou Pester 4.x; não exigem PowerShell 7, rede externa nem banco:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests/dev/Run-Tests.ps1
```

Exercitam configuração, ordem, timeouts, TLS, falhas, cancelamento, isolamento de ambiente e processos auxiliares reais com descendentes. Não encerram processos do usuário. Não foram adicionados ao workflow Linux; os jobs existentes de backend e frontend permanecem compatíveis.

Para um teste real opcional no Windows, com o setup concluído e `WEBCHANGE_TEST_CONNECTION` apontando para outro banco:

```powershell
dotnet run --project tests/dev/IntegrationProbe
# Para conferir Ctrl+C no terminal:
dotnet run --project tests/dev/IntegrationProbe -- --ctrl-c
```

Esse teste cria um esquema vazio descartável no banco de testes, aplica migrations somente nesse esquema, inicia os três serviços, verifica página HTTPS, proxy, CSRF e scheduler autenticado sem trabalhos/e-mails, encerra o inicializador e confere as portas. Remove o esquema em `finally`. O modo padrão testa também a limpeza pelo Windows quando o inicializador é terminado abruptamente. Não execute contra um banco de produção; se o próprio processo de teste for morto à força, um esquema `dev_e2e_*` pode precisar de remoção manual.

Os testes de backend usam `WEBCHANGE_TEST_CONNECTION`: cada fixture cria e remove um esquema isolado, com migrations. A conexão precisa apontar para um banco diferente do desenvolvimento e permitir criação de esquemas. Sem conexão válida os testes de integração falham. Os comandos de backend, frontend, lint, typecheck e build estão na seção **Validação e publicação**.

### Linux/macOS

`start-dev.ps1`, `setup-dev.ps1`, o novo `npm run dev` e os testes de processos são específicos para Windows. Para execução manual nesses sistemas, prepare certificados confiáveis conforme sua plataforma, inicie a API com `dotnet run`, invoque o Next diretamente com `npx next dev --hostname localhost --port 3000 --experimental-https --experimental-https-key <chave-fora-do-repo> --experimental-https-cert <certificado-fora-do-repo>` e configure a confiança TLS do Node na API. O comando `npm run dev` agora seleciona o fluxo Windows; em outros sistemas use o comando Next explícito. O endpoint interno continua aceitando um scheduler externo. Docker Compose permanece uma alternativa opcional apenas para PostgreSQL. O fluxo integrado não promete suporte multiplataforma.

## Autenticação

As rotas ficam sob `/api/auth`: `POST /register`, `POST /login`, `POST /logout` e `GET /me`. Cadastro cria a conta e inicia a sessão. `/me` e `/logout` exigem autenticação. Identity gerencia hashes de senha e bloqueio temporário após tentativas incorretas. Login e cadastro têm limite de dez requisições por minuto por IP.

A interface acessa a API por **mesma origem**, via proxy, usando HTTPS. Antes de cada escrita, faça `GET /api/auth/csrf` e envie o `requestToken` recebido no cabeçalho `X-CSRF-TOKEN`. Após cadastro, login ou logout, obtenha um novo token. Os cookies de sessão e CSRF são `Secure`, `HttpOnly` e `SameSite=Strict`; o JavaScript não precisa lê-los. O navegador envia os cookies automaticamente nas requisições da mesma origem.

Para uma implantação com várias instâncias, será necessário compartilhar as chaves de Data Protection que assinam os cookies. A configuração de produção ainda não faz parte desta etapa.

## Monitoramentos

As rotas autenticadas em `/api/monitors` permitem criar, listar, consultar, editar e excluir monitoramentos. `PATCH /api/monitors/{id}/status` recebe `{"status":"paused"}` ou `{"status":"active"}`. Criação e edição recebem `name`, `url` e `intervalMinutes` (60, 360 ou 1440), além dos campos opcionais `contentSelector`, `keywords` (até dez expressões de até 60 caracteres) e `emailAlertsEnabled`. Há no máximo três monitoramentos por usuário. Escritas exigem o cabeçalho CSRF descrito acima.

A listagem aceita `status=active|paused`, `page` (a partir de 1) e `pageSize` (1 a 100, padrão 20). Retorna `items`, `page`, `pageSize` e `totalCount`. O monitor novo começa ativo e disponível para a primeira verificação imediatamente. Alterar a URL ou o seletor marca uma nova linha de base e antecipa a próxima verificação; alterar somente o intervalo a agenda a partir da atualização. Ao pausar, `nextCheckAt` fica nulo; reativar agenda uma verificação imediata. O histórico anterior é preservado.

Os contratos HTTP usam DTOs (`MonitorRequest` e `MonitorResponse`) para não expor diretamente a entidade do EF Core. `TimeProvider` fornece o horário UTC para agendamento e facilita testes determinísticos. Uma transação com bloqueio da linha do usuário mantém o limite de três monitores mesmo com criações simultâneas.

## Verificações, histórico e notificações

Configure `InternalJobs__Token` com um segredo aleatório. Em desenvolvimento, `dev.ps1` chama `POST /internal/jobs/process-due` com `Authorization: Bearer <segredo>` a cada minuto. O endpoint permanece disponível para um agendador externo: cria trabalhos para monitores vencidos e processa até dez verificações por chamada. O banco guarda trabalhos pendentes, leases temporárias e resultados. Uma lease expirada pode ser retomada, e só o detentor atual do token pode concluir uma execução. Uma falha HTTP registra um resultado `failed`, sem criar alteração.

### Preparação para Google Cloud Scheduler

Em um futuro deploy, crie **um** job HTTP com cron `* * * * *`, método `POST` e destino HTTPS `/internal/jobs/process-due`. Use uma conta de serviço dedicada com `roles/run.invoker` no serviço Cloud Run e configure token OIDC com audiência igual à URL base do serviço. O Cloud Scheduler envia esse token no cabeçalho `Authorization`. Antes do deploy, adapte a autenticação da rota para aceitar a identidade OIDC validada pelo Cloud Run **sob uma configuração explícita de produção**, mantendo o segredo Bearer para o desenvolvimento local; o endpoint atual exige o segredo Bearer e ainda não aceita OIDC como substituto. Não exponha o serviço sem a proteção IAM nem grave segredos na definição do job. Configure o timeout e monitore falhas, atrasos e custo. O deploy não faz parte desta etapa. Consulte a [documentação de autenticação do Cloud Scheduler](https://docs.cloud.google.com/scheduler/docs/http-target-auth) e a [integração com Cloud Run](https://docs.cloud.google.com/run/docs/triggering/using-scheduler).

`POST /api/monitors/{id}/checks` enfileira uma verificação manual e retorna `202 Accepted`; exige sessão e CSRF e monitor ativo. O intervalo mínimo entre pedidos manuais é configurado por `ManualCheckCooldownMinutes`, com padrão de cinco minutos. Em `Development`, defina `ManualCheckCooldownMinutes=0` no `.env` para permitir pedidos consecutivos; fora de `Development`, o mínimo continua sendo cinco minutos. `GET /api/monitors/{id}/checks` e `GET /api/monitors/{id}/changes` oferecem histórico paginado com filtros `from` e `to` em UTC; o histórico de verificações também aceita `result`. `GET /api/changes/{id}` retorna textos anterior/novo e trechos removidos/incluídos. `GET /api/dashboard` retorna contadores. `GET /api/notifications` lista alertas paginados, com filtro opcional `unread`; `PATCH /api/notifications/{id}/read` marca um alerta como lido e exige CSRF. Todos esses dados são filtrados pelo usuário autenticado.

A primeira leitura bem-sucedida cria o baseline. Leituras com texto normalizado idêntico não geram outra versão. Uma alteração cria snapshot e evento na mesma transação, com alerta interno somente se o filtro de palavras-chave corresponder. Alterar a URL ou o seletor inicia novo baseline e preserva o histórico anterior. A limpeza por retenção permanece para uma etapa posterior.

## Seletor CSS e palavras-chave

O campo **Seletor CSS** aceita, por exemplo, `main`, `.noticias` ou `#avisos`. Apenas o texto visível dos elementos encontrados entra no hash e no diff. Uma área sem correspondência registra `selector_no_match` na verificação, sem criar snapshot vazio ou alerta falso. Mudanças fora da área selecionada não alteram o histórico. Um seletor inválido é rejeitado ao salvar. Trocar o seletor redefine o baseline; trocar somente as palavras-chave não o redefine.

As palavras-chave são expressões separadas por linha ou vírgula no formulário. Sem elas, toda mudança real gera alerta. Com elas, uma mudança gera alerta se o **novo texto monitorado** contém qualquer expressão, sem diferenciar maiúsculas e minúsculas. O termo pode já estar presente em uma parte que não mudou. Mudanças que não correspondem ainda aparecem no histórico e no diff.

## Alertas por e-mail

Ative **Alertas por e-mail** no monitor. Apenas mudanças reais que passam pelo filtro de palavras-chave geram um pedido de envio. O endereço de destino é o e-mail confirmado da conta; baseline, falhas e contas sem confirmação não geram e-mail. O pedido entra na tabela `EmailOutbox` na mesma transação do evento. O endpoint central processa depois até dez entregas por chamada, com claim concorrente, lease, até cinco tentativas e backoff. Pedidos pendentes por mais de 24 horas expiram, evitando envio tardio após longa indisponibilidade. Os estados `pending`, `sending`, `sent` e `failed` ficam no banco; o painel de notificações mostra pendências e falhas da conta. Falhas de entrega não removem a notificação interna. Uma chave única por alteração evita dois pedidos lógicos, mas o protocolo SMTP não garante entrega exatamente uma vez após uma interrupção entre envio e gravação de `sent`.

Sem configuração de e-mail, a API continua funcionando e o canal aparece como indisponível. Para testar sem enviar mensagens reais, acrescente ao `.env` em `Development`:

```dotenv
Email__Mode=File
Email__FileDirectory=.local-emails
Email__PublicBaseUrl=https://localhost:3000
```

Reinicie a API, cadastre-se e, no formulário de monitor, clique em **Enviar confirmação**. Abra o arquivo novo em `.local-emails` e visite o link de confirmação. Ative os alertas no monitor, faça uma leitura inicial e altere uma página HTML pública sob seu controle. `localhost` e IPs privados são bloqueados pela proteção SSRF. Após `powershell -NoProfile -ExecutionPolicy Bypass -File ./dev.ps1 -Once` ou a próxima rodada do scheduler, confira a notificação interna e o novo arquivo de e-mail. O arquivo de sandbox é ignorado pelo Git e pode conter o endereço da conta e a URL monitorada.

Para SMTP real, defina `Email__Mode=Smtp`, `Email__Host`, `Email__Port`, `Email__From`, `Email__Username`, `Email__Password` e `Email__PublicBaseUrl` (origem HTTPS do frontend), com segredos apenas no ambiente ou secret manager. O envio usa TLS. Não há provedor contratado ou entrega real habilitada neste repositório. Revise verificação de domínio, limites do provedor e prevenção de abuso antes de permitir cadastros públicos.

## Validação e publicação

### Integração contínua

O workflow [CI](.github/workflows/ci.yml) roda em pushes para `main` e pull requests destinados a `main`. Os jobs **Backend (.NET 10)** e **Frontend (Node 22)** aparecem separadamente na aba **Actions** do GitHub. Abra uma execução e o job desejado para ver os logs, a quantidade de testes, a duração e os nomes dos testes que falharam. Os artefatos `backend-test-results` (TRX) e `frontend-test-results` (JUnit XML) ficam na seção **Artifacts** da execução, inclusive quando um teste falha. O CI remoto ainda precisa ser confirmado após o primeiro push.

O backend usa fakes de rede e e-mail, diretórios temporários para o modo File e um PostgreSQL temporário com banco `webchange_test`. Cada classe de testes de integração cria e remove um esquema isolado; migrations são aplicadas nesse esquema. A conexão `WEBCHANGE_TEST_CONNECTION` vem do ambiente no CI e pode vir do `.env` localmente; se estiver ausente, os testes de integração falham em vez de serem ignorados. Para executar os mesmos comandos localmente, configure essa conexão para um banco **diferente** do desenvolvimento. Na raiz do repositório:

```powershell
dotnet restore WebChangeRadar.slnx
dotnet build WebChangeRadar.slnx --configuration Release --no-restore
dotnet test backend/tests/WebChangeRadar.UnitTests/WebChangeRadar.UnitTests.csproj --configuration Release --no-build
dotnet test backend/tests/WebChangeRadar.IntegrationTests/WebChangeRadar.IntegrationTests.csproj --configuration Release --no-build
```

Se a API local em execução bloquear arquivos de saída no Windows, use `dotnet test WebChangeRadar.slnx --no-restore -p:OutputPath=bin/Audit/ -p:UseAppHost=false`. O transporte SMTP real e sites públicos não são exercitados pelos testes. No diretório `frontend`, execute:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

Para validação manual, use uma página HTML pública de teste sob seu controle: crie o monitor com seletor `main` e palavra-chave `lançamento`; rode a primeira checagem, altere apenas um `aside` e confirme que não há mudança; altere o texto de `main` sem o termo e confirme histórico sem alerta; altere `main` incluindo o termo e confirme alerta. A lista e as notificações devem se atualizar em até cerca de 30 segundos com a aba visível ou ao clicar **Atualizar**. Um monitor vencido exibe **aguardando verificação** até a conclusão real. O scheduler local continua sendo único, a cada minuto, e respeita a frequência de cada monitor. Em 30 dias, um job externo por minuto representa aproximadamente 43.200 invocações para todos os usuários juntos; as coletas HTTP são consumo adicional.

O deploy permanece pendente: validar uma hospedagem que execute o servidor Next.js com proxy de mesma origem, configurar Data Protection compartilhado, adaptar autenticação OIDC do endpoint interno para Cloud Scheduler/Cloud Run, definir banco gerenciado, retenção e rollback, e conferir preços e cotas atuais. Não há infraestrutura publicada nem recursos pagos ativados.
