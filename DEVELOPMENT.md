# Ambiente integrado de desenvolvimento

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

`/health` permanece inalterado. `/health/ready`, `/internal/jobs/health` e o rewrite de readiness só existem em Development. A resposta contém somente serviço, status e uma identificação não secreta da execução. A autenticação interna reutiliza a mesma validação Bearer da rota de processamento.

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
