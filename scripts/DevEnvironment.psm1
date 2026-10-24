Set-StrictMode -Version 2.0

function Get-DevPaths {
    param([string]$Root = (Split-Path $PSScriptRoot -Parent))
    $rootPath = [IO.Path]::GetFullPath($Root).TrimEnd('\')
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $id = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($rootPath.ToLowerInvariant())))).Replace('-', '').Substring(0, 16) }
    finally { $sha.Dispose() }
    $certDirectory = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'WebChangeRadar\https'
    [pscustomobject]@{
        Root = $rootPath
        Frontend = Join-Path $rootPath 'frontend'
        Project = Join-Path $rootPath 'backend\src\WebChangeRadar.Api'
        Certificate = Join-Path $certDirectory 'localhost.pem'
        Key = Join-Path $certDirectory 'localhost.key'
        CertificateDirectory = $certDirectory
        SessionLock = Join-Path ([IO.Path]::GetTempPath()) "WebChangeRadar-$id-session.lock"
        SchedulerLock = Join-Path ([IO.Path]::GetTempPath()) "WebChangeRadar-$id-scheduler.lock"
    }
}

function Read-DevEnv {
    param([string]$Path)
    $values = @{}
    foreach ($line in [IO.File]::ReadAllLines($Path)) {
        $trimmed = $line.Trim().TrimStart([char]0xFEFF)
        if ($trimmed -match '^([\p{L}_][\p{L}\p{Nd}_]*)\s*=(.*)$') {
            $value = $matches[2].Trim()
            if ($value.Length -ge 2 -and $value[0] -eq $value[$value.Length - 1] -and $value[0] -in @([char]34, [char]39)) {
                $value = $value.Substring(1, $value.Length - 2)
            }
            $values[$matches[1]] = $value
        }
    }
    return $values
}

function Get-DevSetting {
    param([hashtable]$Values, [string]$Name)
    $value = [Environment]::GetEnvironmentVariable($Name)
    if ($null -ne $value) { return $value }
    return $Values[$Name]
}

function Enter-DevLock {
    param([string]$Path, [string]$Label)
    try { return [IO.File]::Open($Path, 'OpenOrCreate', 'ReadWrite', 'None') }
    catch { throw "$Label já está em execução neste repositório, ou o arquivo de trava não está acessível. Encerre a outra sessão e tente novamente." }
    # Do not unlink lock files: deleting an open lock introduces a concurrent-start race.
}

function Initialize-DevProcessType {
    if (-not ('WebChangeRadar.Development.ProcessSession' -as [type])) {
        Add-Type -Path (Join-Path $PSScriptRoot 'DevProcesses.cs')
    }
}

function Write-DevMessage {
    param([string]$Service, [string]$Message)
    $color = switch ($Service) { 'API' { 'Cyan' } 'WEB' { 'Magenta' } 'JOBS' { 'Yellow' } 'ERRO' { 'Red' } default { 'Gray' } }
    Write-Host "[$Service] $Message" -ForegroundColor $color
}

function Get-DevRedactions {
    param([hashtable]$Values)
    $secrets = [Collections.Generic.List[string]]::new()
    $all = @{} + $Values
    foreach ($entry in [Environment]::GetEnvironmentVariables().GetEnumerator()) { $all[$entry.Key] = $entry.Value }
    foreach ($name in $all.Keys) {
        if ($name -match '(?i)password|token|secret|connection|apikey') {
            $value = [string]$all[$name]
            if ($value.Length -gt 0) { $secrets.Add($value) }
            if ($name -match '(?i)connection') {
                try {
                    $builder = [System.Data.Common.DbConnectionStringBuilder]::new()
                    # PowerShell's IDictionary adapter treats property assignments
                    # as dictionary keys; call CLR accessors explicitly here.
                    $builder.set_ConnectionString($value)
                    foreach ($key in $builder.get_Keys()) {
                        if ($key -match '(?i)password|pwd') { $secrets.Add([string]$builder.get_Item($key)) }
                    }
                } catch { } # Never echo a malformed connection string.
            }
        }
    }
    return @($secrets | Where-Object { $_.Length -gt 0 } | Sort-Object -Unique | Sort-Object Length -Descending)
}

function Protect-DevText {
    param([string]$Text, [string[]]$Secrets)
    $clean = $Text -replace '\x1B\[[0-?]*[ -/]*[@-~]', ''
    foreach ($secret in $Secrets) { if ($secret.Length -gt 0) { $clean = $clean.Replace($secret, '[SEGREDO]') } }
    $clean = $clean -replace '(?i)(Bearer\s+)\S+', '$1[SEGREDO]'
    return $clean
}

function Show-DevLogs {
    param($Context)
    for ($i = 0; $i -lt 200; $i++) {
        $line = $Context.Session.TakeLog()
        if ($null -eq $line) { break }
        Write-DevMessage $line.Service (Protect-DevText $line.Text $Context.Secrets)
    }
}

function Assert-DevRunning {
    param($Context)
    if ($Context.Session.Cancelled) { throw [OperationCanceledException]::new('Encerramento solicitado pelo usuário.') }
    foreach ($service in $Context.Processes.Keys) {
        $process = $Context.Processes[$service]
        if ($process.HasExited) {
            Show-DevLogs $Context
            throw "$service encerrou inesperadamente (código $($process.ExitCode)). Consulte os logs acima."
        }
    }
}

function Start-DevProcess {
    param($Context, [string]$Service, [string]$Executable, [string[]]$Arguments, [string]$Directory, [hashtable]$Environment = @{})
    Assert-DevRunning $Context
    $process = $Context.Session.Start($Service, $Executable, $Arguments, $Directory, $Environment)
    $Context.Processes[$Service] = $process
    return $process
}

function Wait-DevCommand {
    param($Context, [string]$Executable, [string[]]$Arguments, [string]$Directory, [int]$TimeoutSeconds = 120, [hashtable]$Environment = @{})
    $process = Start-DevProcess $Context 'CHECK' $Executable $Arguments $Directory $Environment
    $timer = [Diagnostics.Stopwatch]::StartNew()
    try {
        while (-not $process.HasExited) {
            if ($Context.Session.Cancelled) { throw [OperationCanceledException]::new() }
            Show-DevLogs $Context
            if ($timer.Elapsed.TotalSeconds -ge $TimeoutSeconds) { throw "Timeout de $TimeoutSeconds s na verificação de pré-requisitos." }
            Start-Sleep -Milliseconds 100
        }
        Show-DevLogs $Context
        if ($process.ExitCode -ne 0) { throw "Verificação falhou (código $($process.ExitCode)). Consulte o diagnóstico acima." }
    } finally { $Context.Processes.Remove('CHECK'); $process.Dispose() }
}

function Assert-DevFile {
    param([string]$Path, [string]$Help)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "Arquivo obrigatório ausente: $Path. $Help" }
}

function Get-DevTool {
    param([string]$Name, [string]$Help)
    $command = Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($null -eq $command) { throw "Dependência ausente: $Name. $Help" }
    return $command.Source
}

function Assert-DevTools {
    $dotnet = Get-DevTool 'dotnet.exe' 'Instale o SDK do .NET 10 e abra outro terminal.'
    $node = Get-DevTool 'node.exe' 'Instale Node.js 22.19+ ou 24.6+ e abra outro terminal.'
    $npm = Get-DevTool 'npm.cmd' 'Instale o npm fornecido com o Node.js.'
    $sdk = & $dotnet --version
    if ($LASTEXITCODE -ne 0 -or $sdk -notmatch '^(\d+)\.' -or [int]$matches[1] -lt 10) { throw 'SDK incompatível. Instale o SDK do .NET 10.' }
    $runtimes = & $dotnet --list-runtimes
    if ($LASTEXITCODE -ne 0 -or -not ($runtimes -match '^Microsoft.AspNetCore.App 10\.')) { throw 'Instale o runtime ASP.NET Core 10 (incluído no SDK .NET 10).'}
    & $node (Join-Path (Split-Path $PSScriptRoot -Parent) 'frontend\scripts\dev.mjs') --check-runtime
    if ($LASTEXITCODE -ne 0) { throw 'Node incompatível com o trust store do Windows. Instale Node.js 22.19+ ou 24.6+.' }
    if ([Environment]::GetEnvironmentVariable('NODE_TLS_REJECT_UNAUTHORIZED') -eq '0') { throw 'Remova NODE_TLS_REJECT_UNAUTHORIZED=0 do terminal. A verificação TLS deve permanecer ativa.' }
    Write-DevMessage 'CHECK' ".NET SDK $sdk, Node.js e npm encontrados."
    return @{ Dotnet = $dotnet; Node = $node; Npm = $npm; PowerShell = (Get-DevTool 'powershell.exe' 'Ative Windows PowerShell 5.1.') }
}

function Get-DevApiUrls {
    param($Paths)
    $profilePath = Join-Path $Paths.Project 'Properties\launchSettings.json'
    Assert-DevFile $profilePath 'Restaure o perfil https do backend.'
    $settings = Get-Content -LiteralPath $profilePath -Raw -Encoding UTF8 | ConvertFrom-Json
    $urls = @($settings.profiles.https.applicationUrl.Split(';') | ForEach-Object { [uri]$_ })
    if (-not ($urls | Where-Object { $_.Scheme -eq 'https' })) { throw 'O perfil https precisa de uma URL HTTPS.' }
    foreach ($url in $urls) {
        if ($url.Host -ne 'localhost' -or $url.Scheme -notin @('https', 'http') -or $url.AbsolutePath -ne '/') {
            throw 'O perfil de desenvolvimento deve usar origens localhost HTTP/HTTPS sem caminho.'
        }
    }
    return $urls
}

function Assert-DevPorts {
    param([int[]]$Ports)
    $listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    foreach ($port in ($Ports | Select-Object -Unique)) {
        if ($listeners.Port -contains $port) {
            $owner = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
            $detail = if ($owner) { " (PID $($owner.OwningProcess))" } else { '' }
            throw "Porta $port ocupada$detail. Encerre o serviço correspondente ou ajuste explicitamente a configuração. Nenhum processo foi encerrado."
        }
        # Bind also catches reserved/excluded ports; never leave a reservation behind.
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port)
        try { $listener.Start() } catch { throw "Porta $port indisponível ou reservada pelo Windows." } finally { $listener.Stop() }
    }
}

function Assert-DevCertificates {
    param($Paths, $Tools)
    Assert-DevFile $Paths.Certificate 'Execute .\setup-dev.ps1 para preparar HTTPS.'
    Assert-DevFile $Paths.Key 'Execute .\setup-dev.ps1 para preparar HTTPS.'
    & $Tools.Dotnet dev-certs https --check --trust | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Certificado .NET ausente, expirado ou não confiável. Execute .\setup-dev.ps1.' }
    & $Tools.Node (Join-Path $Paths.Frontend 'scripts\dev.mjs') --check
    if ($LASTEXITCODE -ne 0) { throw 'Certificado PEM inválido, expirado ou sem chave correspondente. Execute .\setup-dev.ps1.' }
    # Check the exported leaf against the Windows user store, without changing it.
    $certificate = [Security.Cryptography.X509Certificates.X509Certificate2]::new($Paths.Certificate)
    try {
        $store = [Security.Cryptography.X509Certificates.X509Store]::new('My', 'CurrentUser')
        try {
            $store.Open('ReadOnly')
            $found = $store.Certificates.Find('FindByThumbprint', $certificate.Thumbprint, $false)
            if ($found.Count -eq 0 -or -not $certificate.Verify()) { throw 'O PEM não corresponde a um certificado confiável do usuário. Execute .\setup-dev.ps1.' }
        } finally { $store.Close() }
    } finally { $certificate.Dispose() }
    Write-DevMessage 'CHECK' 'Certificados HTTPS configurados; validação TLS ativa.'
}

function New-DevHttpClient {
    Add-Type -AssemblyName System.Net.Http
    $handler = [Net.Http.HttpClientHandler]::new()
    $handler.UseProxy = $false
    $handler.AllowAutoRedirect = $false
    $client = [Net.Http.HttpClient]::new($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(3)
    return $client
}

function Test-DevTlsFailure {
    param([Exception]$Exception)
    for ($current = $Exception; $null -ne $current; $current = $current.InnerException) {
        if ($current -is [Security.Authentication.AuthenticationException] -or
            ($current -is [Net.WebException] -and $current.Status -in @('TrustFailure', 'SecureChannelFailure'))) { return $true }
    }
    return $false
}

function Wait-DevReady {
    param($Context, [string]$Label, [scriptblock]$Probe, [int]$TimeoutSeconds)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $lastStatus = 'sem resposta'
    do {
        Assert-DevRunning $Context
        Show-DevLogs $Context
        try {
            if (& $Probe) { Assert-DevRunning $Context; return }
            $lastStatus = 'resposta ainda não corresponde ao serviço esperado'
        } catch {
            if (Test-DevTlsFailure $_.Exception) { throw "${Label}: falha na validação do certificado HTTPS. Execute .\setup-dev.ps1; não desative TLS." }
            if ($_.Exception -is [OperationCanceledException] -and $Context.Session.Cancelled) { throw }
            $lastStatus = Protect-DevText $_.Exception.Message $Context.Secrets
        }
        if ($timer.Elapsed.TotalSeconds -ge $TimeoutSeconds) { break }
        Start-Sleep -Milliseconds 250
    } while ($true)
    throw "${Label}: timeout de $TimeoutSeconds s aguardando disponibilidade ($lastStatus). Consulte os logs do serviço."
}

function Test-DevApiReady {
    param($Client, [string]$Url, [string]$SessionId)
    $response = $Client.GetAsync($Url).GetAwaiter().GetResult()
    try {
        if (-not $response.IsSuccessStatusCode) { throw "HTTP $([int]$response.StatusCode): API/banco indisponível. Verifique PostgreSQL, credenciais e migrations; nenhum dado foi alterado pelo preflight." }
        $body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
        return $body.service -eq 'WebChangeRadar.Api' -and $body.status -eq 'ready' -and $body.session -eq $SessionId
    } finally { $response.Dispose() }
}

function Invoke-DevServices {
    param($Context, $Paths, $Tools, [uri[]]$ApiUrls, [int]$FrontendPort = 3000, [int]$TimeoutSeconds = 120)
    $apiUrl = ($ApiUrls | Where-Object { $_.Scheme -eq 'https' } | Select-Object -First 1).GetLeftPart('Authority')
    $webUrl = "https://localhost:$FrontendPort"
    $sessionId = [guid]::NewGuid().ToString('N')
    $backendEnvironment = @{ WEBCHANGE_DEV_SESSION = $sessionId; ASPNETCORE_ENVIRONMENT = 'Development' }
    $runArguments = @('run', '--no-build', '--project', $Paths.Project, '--launch-profile', 'https', '--', '--urls', (($ApiUrls | ForEach-Object { $_.GetLeftPart('Authority') }) -join ';'))
    $client = New-DevHttpClient
    $readyDirectory = Join-Path ([IO.Path]::GetTempPath()) "WebChangeRadar-$sessionId"
    $readyFile = Join-Path $readyDirectory 'scheduler.ready'
    try {
        Write-DevMessage 'CHECK' 'Compilando API e validando PostgreSQL sem alterar dados...'
        Wait-DevCommand $Context $Tools.Dotnet @('build', $Paths.Project, '--nologo', '--verbosity', 'quiet') $Paths.Root $TimeoutSeconds
        Wait-DevCommand $Context $Tools.Dotnet ($runArguments + '--dev-check') $Paths.Root 30 $backendEnvironment
        Write-DevMessage 'CHECK' 'PostgreSQL acessível e migrations aplicadas.'

        Write-DevMessage 'API' 'Iniciando backend...'
        $null = Start-DevProcess $Context 'API' $Tools.Dotnet $runArguments $Paths.Root $backendEnvironment
        Wait-DevReady $Context 'API' { Test-DevApiReady $client "$apiUrl/health/ready" $sessionId } $TimeoutSeconds
        Write-DevMessage 'API' "Backend disponível em $apiUrl"

        Write-DevMessage 'WEB' 'Iniciando frontend com HTTPS...'
        $webEnvironment = @{ API_ORIGIN = $apiUrl; WEBCHANGE_DEV_PORT = [string]$FrontendPort }
        $null = Start-DevProcess $Context 'WEB' $Tools.Node @((Join-Path $Paths.Frontend 'scripts\dev.mjs')) $Paths.Frontend $webEnvironment
        Wait-DevReady $Context 'WEB (página HTTPS)' {
            $response = $client.GetAsync("$webUrl/login").GetAwaiter().GetResult()
            try { return $response.IsSuccessStatusCode -and $response.Content.ReadAsStringAsync().GetAwaiter().GetResult().Contains('WebChange Radar') }
            finally { $response.Dispose() }
        } $TimeoutSeconds
        Wait-DevReady $Context 'WEB (proxy HTTPS para API)' { Test-DevApiReady $client "$webUrl/api/dev/ready" $sessionId } $TimeoutSeconds
        Write-DevMessage 'WEB' "Frontend e proxy disponíveis em $webUrl"

        Write-DevMessage 'JOBS' 'Iniciando agendador existente...'
        $null = [IO.Directory]::CreateDirectory($readyDirectory)
        $null = Start-DevProcess $Context 'JOBS' $Tools.PowerShell @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $Paths.Root 'dev.ps1'), '-ApiUrl', $apiUrl, '-ReadyFile', $readyFile, '-FailOnError') $Paths.Root
        Wait-DevReady $Context 'JOBS' { Test-Path -LiteralPath $readyFile } 30
        Write-DevMessage 'JOBS' 'Agendador autenticado e ativo.'
        Write-Host "`nAMBIENTE PRONTO`nFrontend: $webUrl`nBackend:  $apiUrl`nPressione Ctrl+C para encerrar.`n" -ForegroundColor Green
        while ($true) {
            Assert-DevRunning $Context
            Show-DevLogs $Context
            Start-Sleep -Milliseconds 200
        }
    } finally {
        $client.Dispose()
        # Stop children before deleting their handshake directory, including on Ctrl+C.
        $Context.Session.Dispose()
        foreach ($process in $Context.Processes.Values) { $null = $process.WaitForExit(5000) }
        # Only files created by this invocation; no recursive removal.
        if (Test-Path -LiteralPath $readyFile) { Remove-Item -LiteralPath $readyFile -Force }
        if (Test-Path -LiteralPath $readyDirectory) { [IO.Directory]::Delete($readyDirectory) }
    }
}

function Stop-DevSession {
    param($Context)
    if ($null -eq $Context) { return }
    Write-DevMessage 'STOP' 'Encerrando os processos desta sessão e seus descendentes...'
    $Context.Session.Dispose()
    foreach ($process in $Context.Processes.Values) {
        try { $null = $process.WaitForExit(5000) } finally { $process.Dispose() }
    }
    Show-DevLogs $Context
    Write-DevMessage 'STOP' 'Sessão encerrada.'
}

Export-ModuleMember -Function *-Dev*
