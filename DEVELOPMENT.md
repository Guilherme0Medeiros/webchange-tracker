# Ambiente integrado de desenvolvimento

## Banco hospedado no Neon

O Neon usa PostgreSQL, portanto o projeto mantém o provider Npgsql e as migrations existentes. Crie um projeto no painel do Neon e abra **Connect** para obter host, banco, usuário e senha. Escolha uma região próxima ao backend.

No `.env` local, substitua apenas `ConnectionStrings__DefaultConnection` pelo formato Npgsql abaixo. Em produção, configure a mesma chave como variável de ambiente da hospedagem; a API não carrega `.env` em Production.

```dotenv
ConnectionStrings__DefaultConnection=Host=ep-your-endpoint.region.aws.neon.tech;Port=5432;Database=neondb;Username=neondb_owner;Password=replace-with-neon-password;SSL Mode=VerifyFull;Channel Binding=Require;Timeout=30;Maximum Pool Size=10
```

Use o endpoint direto, sem `-pooler` no host, para aplicar migrations. Para esta API pequena, a conexão direta também pode ser usada em execução, com o pool local limitado a dez conexões. Não cole uma URL `postgresql://` no lugar da string Npgsql e não habilite `Trust Server Certificate`.

Depois de preencher a conexão, execute na raiz do repositório:

```powershell
dotnet ef database update --project backend/src/WebChangeRadar.Api
```

O comando cria/atualiza as tabelas no banco selecionado; não copia usuários, monitores ou históricos do PostgreSQL local. Para preservar esses dados, faça uma migração separada com backup e restauração antes de mudar a conexão. Não aponte `WEBCHANGE_TEST_CONNECTION` para esse banco: mantenha um banco de testes separado cujo nome contenha `test`.

O inicializador local continua verificando migrations pendentes antes de iniciar. O scheduler local fará verificações e enviará alertas usando o banco selecionado; pare a execução local antes de iniciar o ambiente publicado com o mesmo banco.

Referências: [conexão com Neon](https://neon.com/docs/connect/connect-from-any-app), [pool e conexão direta](https://neon.com/docs/connect/connection-pooling), [validação TLS do Npgsql](https://www.npgsql.org/doc/security.html).

## Atualizações de segurança

As dependências ASP.NET Core/EF Core estão alinhadas em 10.0.16. O runtime ASP.NET Core usado para executar a API também precisa ser 10.0.16 ou posterior na linha 10.0; atualizar apenas os pacotes não atualiza o runtime instalado. Confira `dotnet --list-runtimes` e atualize o SDK/runtime antes do deploy. O CLI `dotnet-ef` deve acompanhar a versão do EF Core ao executar migrations.

O frontend usa Next.js 15.5.31 ou posterior na linha 15. O `overrides` em `frontend/package.json` faz o Next utilizar a versão corrigida de PostCSS declarada pelo projeto, pois essa linha do Next ainda fixa uma versão antiga internamente. Preserve o lockfile e valide `npm.cmd audit` e `npm.cmd run build` ao atualizar essa configuração.

## API no Render

O `Dockerfile` na raiz publica somente a API, executa com usuário sem privilégios e usa ASP.NET Core 10.0.16. A porta HTTP interna vem de `PORT` (padrão 10000). O Render fornece HTTPS publicamente e encaminha a chamada por HTTP para o container. O `.dockerignore` restringe o contexto ao código da API e exclui configurações locais, certificados e artefatos.

O `render.yaml` define um Web Service no plano Free. Para usar o Blueprint, publique os arquivos no repositório e, no painel do Render, selecione **New > Blueprint**, conecte o repositório e preencha as variáveis solicitadas. Também é possível criar um Web Service Docker manualmente com contexto na raiz, Dockerfile `./Dockerfile` e Health Check Path `/health`. Se o serviço já foi criado com `/health/ready`, altere essa opção no painel: a sondagem periódica do Render deve usar `/health`, sem consultar o Neon.

| Variável no Render | Valor |
| --- | --- |
| `ASPNETCORE_ENVIRONMENT` | `Production` |
| `ConnectionStrings__DefaultConnection` | Conexão Npgsql do Neon com TLS. |
| `InternalJobs__Token` | Segredo aleatório; o Blueprint gera um valor. O agendador externo deve usar o mesmo segredo. |
| `FrontendProxy__Token` | Outro segredo gerado pelo Blueprint; copie para `API_PROXY_TOKEN` na Vercel. |
| `Email__Mode` | `Brevo` |
| `Email__BrevoApiKey` | Chave da API do Brevo. |
| `Email__From` | Remetente verificado no Brevo. |
| `Email__FromName` | `WebChange Radar` |
| `Email__PublicBaseUrl` | Origem HTTPS definitiva do frontend na Vercel. |

Não importe o `.env` local inteiro: senhas do PostgreSQL local, conexão de testes e ajustes exclusivos de Development não pertencem ao Render. Nenhuma credencial é incluída na imagem ou no Blueprint.

Em Production, Data Protection persiste as chaves na tabela `DataProtectionKeys` do Neon com o nome de aplicação estável `WebChangeRadar`. Isso mantém cookies, antiforgery e tokens de confirmação válidos entre reinícios. Development mantém o armazenamento local existente. A mudança inicial para produção pode exigir um novo login. Não remova essa tabela nem compartilhe suas chaves com outras aplicações. As chaves são persistidas em XML sem criptografia adicional pela aplicação; restrinja o acesso ao banco e aos backups.

Antes de iniciar a versão nova no Render ou localmente, aplique a migration `PersistDataProtectionKeys`:

```powershell
dotnet ef database update --project backend/src/WebChangeRadar.Api
```

O container não executa migrations automaticamente. `/health` verifica apenas o processo, sem acessar o banco, e é a sondagem do Render. `/health/ready` consulta a conexão e migrations e retorna 200 ou 503, sem dados de conexão; use no início de uma sessão, na execução horária do agendador ou em diagnóstico pontual. A identificação de sessão local só aparece em Development.

Quando `RENDER=true` (variável fornecida pela plataforma) e o ambiente é Production, a API processa `X-Forwarded-Proto` e `X-Forwarded-For` apenas do salto mais próximo. Isso permite cookies seguros atrás da terminação TLS. Essa configuração pressupõe o ingresso controlado do Render, que não expõe diretamente a porta do container. Não defina `RENDER=true` em um servidor exposto diretamente. A API não aceita `X-Forwarded-Host`. Para rate limiting, o proxy Next encaminha o endereço fornecido pela Vercel em um cabeçalho autenticado com `FrontendProxy__Token`. A API ignora endereços com token incorreto; acessos diretos usam o endereço do ingresso. Valide os limites também no ambiente publicado.

O navegador deve continuar acessando a API pelo proxy `/api` do frontend, com `API_ORIGIN=https://seu-servico.onrender.com` na Vercel. Essa arquitetura usa a mesma origem para cookies e antiforgery, sem precisar liberar CORS entre domínios.

Para validar a imagem quando Docker estiver disponível:

```powershell
docker build -t webchange-radar-api .
docker run --rm -p 10000:10000 --env-file .env -e ASPNETCORE_ENVIRONMENT=Production webchange-radar-api
```

Esse comando local verifica `/health/ready` em HTTP; autenticação exige HTTPS e não deve ser testada por HTTP puro. Pare o ambiente local que usa o mesmo banco antes do teste. Para simular o Render, utilize um proxy HTTPS controlado.

O deploy completo ainda depende do agendador online, da configuração do frontend e do teste dos fluxos públicos. O Blueprint prepara a API e não cria recursos externos no Neon, Brevo ou Vercel. Nesta máquina, Docker não está instalado; a publicação .NET e os testes podem ser executados, mas a construção da imagem precisa ser validada em um ambiente com Docker.

Referências: [Web Services e TLS no Render](https://render.com/docs/web-services), [limitações do plano gratuito](https://render.com/docs/free), [Data Protection no EF Core](https://learn.microsoft.com/aspnet/core/security/data-protection/configuration/overview), [proxies no ASP.NET Core](https://learn.microsoft.com/aspnet/core/host-and-deploy/proxy-load-balancer).

## Agendamento online com GitHub Actions

O workflow `.github/workflows/scheduled-checks.yml` chama a API diretamente, sem passar pela Vercel. Uma vez por hora, no minuto 17 UTC (`17 * * * *`), verifica `/health/ready` e então faz um único `POST /internal/jobs/process-due` com autenticação Bearer. O backend seleciona apenas monitores vencidos e trabalhos pendentes, mantendo os intervalos individuais de 60, 360 ou 1440 minutos. Cada chamada processa até dez verificações, dez entregas de e-mail e limpa até cem demonstrações expiradas. Filas maiores podem precisar de vários ciclos.

A limpeza também ocorre na criação de uma demonstração. Não existe worker de limpeza com consultas periódicas nem cron de aquecimento a cada cinco minutos. Sem visitantes, o Render pode dormir e o Neon pode suspender o compute entre as execuções. Isso reduz o consumo automático; não garante franquia ilimitada. Acompanhe as métricas do Neon, sobretudo com uma aba do site aberta atualizando os dados. O PowerShell local executa uma chamada inicial e depois usa intervalo de 60 minutos. Para testes rápidos contra PostgreSQL local, `dev.ps1 -IntervalMinutes 1` permite reduzir esse intervalo; não execute outro agendador junto do inicializador integrado. Encerre `start-dev.ps1` ao terminar os testes com o Neon.

Depois que a API estiver publicada, abra **Settings > Secrets and variables > Actions** no repositório e configure:

| Tipo | Nome no GitHub | Valor |
| --- | --- | --- |
| Variable | `WEBCHANGE_API_URL` | Origem HTTPS da API no Render, sem caminho: `https://seu-servico.onrender.com`. |
| Secret | `INTERNAL_JOBS_TOKEN` | Exatamente o valor de `InternalJobs__Token` configurado no Render. |
| Variable | `ENABLE_SCHEDULED_CHECKS` | `true` para habilitar os disparos automáticos. |

Se o Blueprint gerou o token, copie esse valor do painel do Render para o Secret do GitHub. Não use a chave do Brevo como token de jobs. O `.env` local não é enviado ao GitHub e não precisa mudar para ativar o agendamento online. O workflow não recebe credenciais do banco nem do Brevo.

Para ativar com segurança operacional:

1. Publique o workflow e o script na branch padrão do repositório.
2. Configure a URL e o Secret, mantendo `ENABLE_SCHEDULED_CHECKS` ausente ou `false`.
3. Pare o agendador local se ele usa o mesmo banco de produção.
4. Abra **Actions > Scheduled checks > Run workflow** e execute na branch padrão. O disparo manual valida a configuração mesmo com a agenda desabilitada.
5. Confirme a execução e as contagens no log; depois defina `ENABLE_SCHEDULED_CHECKS=true`.

O script espera a API acordar com até seis sondagens de 30 segundos, com pausas de cinco segundos. O POST tem timeout de três minutos e não é repetido no mesmo ciclo: se a conexão cair, o servidor pode já ter processado o trabalho. As filas e leases do backend permitem retomada nos ciclos seguintes. Execuções do workflow usam o mesmo grupo de concorrência e não interrompem uma execução em andamento. Não há garantia de entrega de e-mail exatamente uma vez.

O cliente exige HTTPS, recusa redirecionamentos e envia o token apenas ao endpoint de processamento. Falhas não imprimem respostas completas, credenciais nem exceções de transporte. Consulte o log do Render quando o workflow informar falha no banco ou nas migrations. As contagens de entregas indicam itens processados, não confirmação de recebimento na caixa de entrada.

O GitHub Actions pode atrasar ou descartar execuções agendadas durante sobrecarga. Em repositórios públicos, a agenda é desativada após 60 dias sem atividade. A agenda horária pode atrasar verificações automáticas em até um ciclo adicional, além de eventuais atrasos da plataforma. Retentativas de e-mail também aguardam o próximo ciclo, mesmo quando o horário persistido de backoff já venceu. Repositórios privados estão sujeitos à franquia de minutos da conta. Essas limitações tornam a solução apropriada para demonstração, sem promessa de horário exato. Para suspender o agendamento, altere `ENABLE_SCHEDULED_CHECKS` para `false` ou desabilite o workflow.

**Verificar agora** não depende dessa agenda: cria uma execução persistida e processa especificamente seu identificador na mesma solicitação. O limite é fixo, inclusive em Development: duas solicitações por monitor nos últimos cinco minutos. Um bloqueio de linha serializa a reserva da cota; falhas também consomem uma solicitação. Com uma leitura em andamento, responde `409`; quando a cota acaba, responde `429` com `Retry-After`. A resposta `202` mantém o contrato de aceitação e informa o estado atual da execução. O alerta elegível para e-mail da mudança manual é tentado imediatamente, sem processar a fila inteira. Se a solicitação for interrompida, o registro e o lease permitem recuperação pelo agendador; uma verificação não é repetida automaticamente pelo frontend.

Validação local sem chamadas externas:

```powershell
python -m unittest discover -s tests/jobs -v
```

Esses testes também executam no CI. O PowerShell `dev.ps1` continua sendo o agendador do ambiente local; a agenda do GitHub só começa após publicar e configurar o workflow.

Referências: [eventos agendados no GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule), [Secrets no Actions](https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions).

## Publicação do frontend na Vercel

1. Publique os commits no GitHub. Crie o serviço no Render usando o Blueprint, preencha Neon/Brevo e confirme `/health/ready`. As migrations já aplicadas precisam corresponder à versão publicada.
2. Na Vercel, importe o repositório, selecione **Root Directory = frontend** e **Framework Preset = Next.js**. Use os comandos e a saída padrão; não configure exportação estática, pois o proxy usa Route Handlers Node.
3. Configure `API_ORIGIN=https://seu-servico.onrender.com` (sem caminho) e `API_PROXY_TOKEN` com o valor exato de `FrontendProxy__Token` do Render. Veja `frontend/.env.example`. Não use prefixo `NEXT_PUBLIC_`: são variáveis exclusivas do servidor.
4. Publique o frontend e ajuste `Email__PublicBaseUrl` no Render para a origem definitiva `https://seu-projeto.vercel.app`. Enquanto a Vercel não fornecer o domínio, pode manter temporariamente `https://localhost:3000`; não solicite e-mails até trocar esse valor e concluir o redeploy.
5. Configure o agendamento no GitHub conforme a seção anterior, teste o disparo manual e habilite a agenda. Pare o agendador local se usa o mesmo banco.
6. Valide no domínio publicado: demonstração, cadastro, logout/login, confirmação, criação de monitor, verificação e alerta. A imagem Docker e o ingresso das hospedagens ainda precisam dessa validação real.

O proxy `/api/[...path]` encaminha cookies/CSRF, preserva múltiplos `Set-Cookie` e impede cache. O destino é fixado por `API_ORIGIN`, com caminhos restritos à API pública. Redirecionamentos são recusados, exceto o link de confirmação de e-mail, que pode voltar a `/dashboard` na própria origem. Cabeçalhos Radar enviados pelo visitante são substituídos. O endereço fornecido pelo ingresso da Vercel é encaminhado com um segredo separado do token de agendamento.

O cliente consulta `/api/service-status` antes das chamadas, sem enviar cookies ao backend na sondagem. Requisições concorrentes compartilham a espera e o resultado positivo é reutilizado por 30 segundos. Após três segundos, aparece uma mensagem sobre a inicialização do serviço. A espera termina após aproximadamente 90 segundos com erro e possibilidade de tentar novamente. Apenas sondagens são repetidas: login, cadastros e alterações não são reenviados automaticamente. Se a resposta de uma gravação for perdida, confira o estado no sistema antes de repeti-la. O servidor limita sondagens a oito segundos e chamadas normais a 25 segundos.

Contas normais recebem um guia no primeiro acesso ao painel: URL/frequência, foco do texto, primeira leitura, confirmação/alertas e comparação. O fechamento fica salvo por usuário neste navegador; **Como usar o Radar** reabre o guia. A demonstração mantém seu tutorial separado e seus exemplos temporários.

O `.env` local permanece independente. A Vercel não recebe credenciais do banco nem do Brevo. Mudanças de variáveis na Vercel exigem um novo deployment; use o domínio principal para os links de e-mail.

Referências: [Next.js na Vercel](https://vercel.com/docs/frameworks/nextjs), [cabeçalhos da Vercel](https://vercel.com/docs/headers/request-headers).

## Decisões e auditoria

O repositório usa .NET 10, Next.js 15, PostgreSQL local e o scheduler HTTP de `dev.ps1`. O perfil `https` declara HTTPS em 7010 e HTTP em 5010. A interface usa cookies seguros e antiforgery, fazendo proxy de `/api/*` pelo servidor Next para `API_ORIGIN`, cujo padrão é `https://localhost:7010`. O `.env` é carregado pela API somente em Development; configurações já presentes têm prioridade. O scheduler mantém a prioridade do token do ambiente sobre o arquivo.

Não havia um inicializador integrado versionado para auditar: existiam três comandos manuais. Por isso, os problemas anteriores são **causas prováveis identificadas no código**, sem atribuição a uma implementação ausente:

- `/health` era apenas liveness: retornava Healthy mesmo com banco inacessível ou migrations pendentes.
- A geração automática do certificado pelo Next podia baixar mkcert, alterar `.gitignore`, instalar confiança em outros stores e voltar silenciosamente para HTTP. O código instalado de Next 15.5.28 confirma esse fallback.
- A escolha implícita da porta permitia trocar 3000 por outra porta, divergindo da configuração de links/cookies esperada.
- O README exigia `NODE_EXTRA_CA_CERTS` com um PEM público não preparado pelos comandos documentados. O proxy podia iniciar sem confiar no certificado da API.
- O scheduler aceitava qualquer health HTTP bem-sucedido, ocultava erros de TLS durante a espera e não tinha exclusão de instâncias concorrentes. Seu timeout de três minutos também era excessivo para sondagens de inicialização.

## Arquitetura

`start-dev.ps1` é o ponto de entrada; `scripts/DevEnvironment.psm1` contém funções de configuração, verificações, sondagem, supervisão e limpeza. `setup-dev.ps1` concentra as alterações iniciais de confiança e a instalação opcional de dependências. Não há migrations automáticas, novo servidor PostgreSQL, Docker obrigatório ou alterações nas regras de negócio.

A sequência é:

1. Adquirir trava exclusiva por repositório e conferir que não existe scheduler separado ativo.
2. Validar ferramentas, `.env`, dependências, portas e certificados.
3. Compilar a API e executar `--dev-check`: conectar com Npgsql/EF e consultar migrations, sem alterar dados nem abrir listeners.
4. Iniciar a API no perfil existente, fixando explicitamente suas URLs. Aguardar `/health/ready`, com identidade `WebChangeRadar.Api`, banco pronto e identificador aleatório desta execução.
5. Iniciar o launcher Next. Validar `/login` em HTTPS e `/api/dev/ready`, que deve devolver a mesma identidade e sessão pelo proxy HTTPS.
6. Iniciar o `dev.ps1` existente. Antes de criar o sinal de prontidão, o scheduler valida o token em `GET /internal/jobs/health`, sem disparar verificações. Depois mantém o tick imediato e a cadência existentes.
7. Anunciar o ambiente e supervisionar continuamente os três processos. Uma saída inesperada encerra todos os demais. Não há reinícios automáticos.

As sondagens têm timeout, repetição limitada pelo prazo, verificação de processo e diagnóstico específico de TLS. O padrão é 120 segundos por etapa; solicitações individuais de readiness têm limite de três segundos. O preflight do banco tem limite de cinco segundos dentro da API e de 30 segundos no comando externo. O scheduler tem clientes separados para readiness (três segundos) e processamento (três minutos), sem modificar propriedades de um HttpClient já utilizado.

`/health` permanece inalterado. `/health/ready` existe também em Production, sem identificação de sessão. `/internal/jobs/health` e o rewrite local de readiness só existem em Development. A resposta local contém somente serviço, status e uma identificação não secreta da execução. A autenticação interna reutiliza a mesma validação Bearer da rota de processamento.

## Certificados e ambiente

O setup reutiliza `dotnet dev-certs https --trust` e exporta PEM/chave para `%LOCALAPPDATA%\WebChangeRadar\https`. A ACL da pasta permite acesso somente ao usuário atual e é aplicada antes da exportação. A chave fica sem senha para o servidor Node conseguir lê-la; não deve ser copiada para o repositório ou compartilhada. O setup não limpa outros certificados. Reexecutá-lo com os arquivos válidos preserva a exportação existente.

O Next recebe `--experimental-https-key` e `--experimental-https-cert`, evitando geração automática e fallback. Seu launcher verifica validade, hostname e correspondência da chave. O inicializador também verifica a confiança e a presença do certificado no store do usuário. Antes de iniciar Next, o launcher faz uma chamada Node HTTPS à API usando o store do Windows.

`--use-system-ca` é aplicado por `NODE_OPTIONS` somente ao Next e seus workers. O script verifica suporte real da versão instalada; recomenda Node 22.19+ ou 24.6+. A opção `TRUST_STORES` pertence ao mkcert, que não é necessário neste fluxo. Nenhum store Java/NSS é alterado, nenhuma variável permanente é criada e a validação TLS permanece ativa. A codificação UTF-8 do console é restaurada ao sair do inicializador.

## Processos, Ctrl+C e logs

`scripts/DevProcesses.cs` é carregado por Add-Type e usa APIs Win32 disponíveis no Windows 11. O helper é compatível com o compilador do .NET Framework utilizado pelo Windows PowerShell 5.1.

Cada serviço é criado **suspenso**, associado ao Job Object da sessão e só então retomado. Isso evita a janela de corrida de `Process.Start` seguido de atribuição: um pai rápido poderia criar descendentes antes de entrar no grupo. O handle do Job não é herdado e usa `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`; seus descendentes permanecem no grupo mesmo se o pai intermediário sair. Falha na atribuição termina o processo suspenso e aborta a inicialização. Não se usa busca por nome de executável nem encerramento de processos externos.

`Start-Job` exigiria outro processo PowerShell e não ofereceria por si só propriedade da árvore nativa. `Start-Process` é útil para comandos separados, mas não resolve sozinho o acompanhamento de descendentes e sua corrida de criação. O frontend é iniciado com `node.exe` e a CLI Next diretamente, reutilizando o mesmo launcher de `npm run dev`: não há shell `cmd.exe` interpretando argumentos, expansão de variáveis ou problema de executar `npm.cmd` via ProcessStartInfo. Os caminhos e argumentos passam por quoting apropriado ao Windows.

`Ctrl+C` solicita cancelamento, e `finally` fecha o Job, espera os processos conhecidos e remove o sinal temporário do scheduler. O kernel também fecha o handle se o próprio inicializador terminar abruptamente. O encerramento é por terminação do grupo: não promete concluir requisições ou entregas SMTP em andamento. A fila e suas leases já existentes mantêm a recuperação; as transações do PostgreSQL não são confirmadas parcialmente. Um programa que escape deliberadamente do grupo não faz parte do modelo suportado; os componentes usados não recebem permissão de breakaway.

Travas exclusivas de arquivo, com handle aberto e `FileShare.None`, impedem duplicação do ambiente e do scheduler, inclusive entre o modo integrado e o separado. Os nomes derivam do caminho normalizado do repositório. O sistema libera a trava ao terminar o processo; arquivos vazios são preservados para evitar a corrida de apagar/recriar uma trava ainda em uso.

Stdout e stderr são lidos por threads .NET em pipes separados e colocados em uma fila compartilhada. Apenas a thread principal escreve no terminal, com prefixo/cor do serviço e ocultação de tokens, senhas de conexão e cabeçalhos Bearer conhecidos. Os erros e stack traces continuam visíveis. A fila limita-se a 4.096 linhas; se o terminal não acompanhar uma rajada, uma mensagem informa a quantidade omitida. Não são criados arquivos de log. Um sinal de readiness sem segredos fica em uma pasta aleatória de `%TEMP%` e é removido na limpeza normal; morte forçada pode deixar esse pequeno marcador sem processos ativos.

## Arquivos

| Arquivo | Responsabilidade |
| --- | --- |
| `start-dev.ps1` | Entrada diária e tratamento final de erros |
| `setup-dev.ps1` | Preparação idempotente de ferramentas, dependências e certificados |
| `scripts/DevEnvironment.psm1` | Configuração, preflight, portas, readiness, logs e supervisão |
| `scripts/DevProcesses.cs` | Propriedade das árvores nativas e captura dos logs |
| `dev.ps1` | Scheduler existente com trava, handshake opcional e modo fail-on-error |
| `frontend/scripts/dev.mjs` | Launcher HTTPS compartilhado pelo comando individual/integrado |
| `frontend/package.json` | `npm run dev` usa o launcher compartilhado |
| `frontend/next.config.ts` | Rewrite técnico de readiness somente em desenvolvimento |
| `backend/src/WebChangeRadar.Api/Configuration/DevelopmentReadiness.cs` | Consulta somente de leitura ao banco e migrations |
| `backend/src/WebChangeRadar.Api/Program.cs` | Preflight e endpoint de readiness em Development |
| `backend/src/WebChangeRadar.Api/Features/Checks/CheckProcessingEndpoints.cs` | Health autenticado sem processar trabalhos; validação Bearer compartilhada |
| `backend/tests/WebChangeRadar.IntegrationTests/DevelopmentReadinessTests.cs` | Identidade, indisponibilidade, migrations, token e isolamento de produção |
| `tests/dev/Run-Tests.ps1`, `DevEnvironment.Tests.ps1`, `fixtures/Child.ps1` | Testes de orquestração e árvores de processos controladas |
| `tests/dev/IntegrationProbe/*` | Integração real opt-in em esquema descartável de teste |
| `README.md`, `DEVELOPMENT.md` | Uso e decisões técnicas |

## Validação executada

Em Windows, com SDK 10.0.402, Node 24.13.0, Next 15.5.28 e PostgreSQL 18:

- Pester 3.4: 26 testes passaram, sem instalação de módulos.
- Backend Release: build passou; 89 testes unitários e 33 de integração passaram.
- Frontend: 23 testes passaram; lint, typecheck e build passaram.
- Setup executado: certificado existente confiado e exportado fora do repositório.
- Idempotência do setup confirmada em duas execuções consecutivas: hashes do certificado e da chave permaneceram iguais. A reaplicação de permissões usa somente DACL, sem solicitar privilégio de auditoria/SACL.
- Preflight somente de leitura executado também contra a configuração atual de desenvolvimento: conexão disponível e migrations aplicadas; nenhum monitor foi processado nesse banco.
- Integração real executada em esquema vazio descartável do banco de testes: API HTTPS, página do frontend, proxy HTTPS, emissão de token CSRF e scheduler autenticado passaram. A chamada de processamento retornou zero trabalhos e zero e-mails; o esquema foi removido.
- Encerramento abrupto do inicializador testado: Job Object liberou as portas 3000, 7010 e 5010.
- Ctrl+C real enviado pelo terminal após prontidão: a limpeza foi executada, as portas foram liberadas e o esquema descartável foi removido. O host `dotnet run` sob o terminal de teste retornou código 1 ao receber Ctrl+C; as verificações do probe confirmaram o encerramento e a limpeza.

As validações locais de build do backend exibiram NU1900 porque a consulta de vulnerabilidades do NuGet não estava acessível no ambiente restrito. A compilação e os testes não falharam. Vitest emitiu um TimeoutNaNWarning sem falhas. Os jobs Linux do GitHub Actions não foram alterados, e o CI remoto não foi executado por esta tarefa. Não foi enviado push.

## Limitações e reprodução

O fluxo integrado e seu launcher são específicos para Windows. PowerShell 7 não é obrigatório nem o ambiente de validação usado. Suporte à confiança de certificados em navegadores com stores próprios depende da configuração do navegador. Uma política corporativa pode impedir scripts ou confiança local; o uso diário não exige elevação.

A garantia de propriedade vale para os processos criados pela sessão. Instâncias iniciadas antes da adoção das travas ou por outro checkout são detectadas pelas portas quando aplicável; o scheduler não promete uma trava distribuída entre máquinas/usuários/checkouts. O banco e suas configurações permanecem sob responsabilidade do desenvolvedor. Nenhuma regra de autenticação, extração, comparação, notificação, e-mail, agendamento, fila ou schema foi alterada.

Comandos de uso e reprodução:

```powershell
.\setup-dev.ps1
.\start-dev.ps1
# Ctrl+C
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests/dev/Run-Tests.ps1
dotnet run --project tests/dev/IntegrationProbe
dotnet run --project tests/dev/IntegrationProbe -- --ctrl-c
```

## Referências técnicas

- [Microsoft: Windows Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)
- [Microsoft: dotnet dev-certs e exportação PEM](https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-dev-certs)
- [Next.js: opções HTTPS da CLI](https://nextjs.org/docs/app/api-reference/cli/next)
- [Node.js: confiança em certificados do sistema](https://nodejs.org/en/learn/http/enterprise-network-configuration)

As decisões também foram verificadas no código instalado de Next 15.5.28 e no fluxo real do projeto; a documentação atual da CLI pode conter opções de versões posteriores.
