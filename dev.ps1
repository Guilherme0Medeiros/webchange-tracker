#Requires -Version 5.1
param([switch]$Once, [string]$ApiUrl = 'https://localhost:7010', [string]$ReadyFile, [switch]$FailOnError,
    [ValidateRange(1, 1440)][int]$IntervalMinutes = 60)

$ErrorActionPreference = 'Stop'
$previousEncoding = [Console]::OutputEncoding
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Net.Http
Import-Module (Join-Path $PSScriptRoot 'scripts\DevEnvironment.psm1') -Force -DisableNameChecking
$paths = Get-DevPaths $PSScriptRoot
$schedulerLock = $null
$client = $null
$probe = $null
try {
    $schedulerLock = Enter-DevLock $paths.SchedulerLock 'O agendador'
    $apiUrl = $ApiUrl.TrimEnd('/')
    if (([uri]$apiUrl).Scheme -ne 'https') { throw 'O agendador requer uma API HTTPS.' }
    $token = [Environment]::GetEnvironmentVariable('InternalJobs__Token')
    if ([string]::IsNullOrWhiteSpace($token)) {
        if (Test-Path -LiteralPath (Join-Path $PSScriptRoot '.env')) {
            $token = (Read-DevEnv (Join-Path $PSScriptRoot '.env'))['InternalJobs__Token']
        }
    }
    if ([string]::IsNullOrWhiteSpace($token)) {
        throw 'Configure InternalJobs__Token no ambiente ou no .env antes de iniciar.'
    }

    $client = [System.Net.Http.HttpClient]::new()
    $client.Timeout = [TimeSpan]::FromMinutes(3)
    $probe = New-DevHttpClient
    Write-Host "Aguardando a API em $apiUrl ..."
    $ready = $false
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        try {
            $response = $probe.GetAsync("$apiUrl/health").GetAwaiter().GetResult()
            $ready = $response.IsSuccessStatusCode -and $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() -eq 'Healthy'
            $response.Dispose()
            if ($ready) { break }
        } catch {
            if (Test-DevTlsFailure $_.Exception) { throw 'Certificado HTTPS não confiável. Execute .\setup-dev.ps1.' }
        }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'A API não ficou disponível. Inicie-a antes do agendador.' }

    if ($ReadyFile) {
        $request = [System.Net.Http.HttpRequestMessage]::new('GET', "$apiUrl/internal/jobs/health")
        $request.Headers.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $token)
        try {
            $response = $probe.SendAsync($request).GetAwaiter().GetResult()
            try {
                if (-not $response.IsSuccessStatusCode) { throw "Falha no health autenticado do agendador (HTTP $([int]$response.StatusCode)). Verifique InternalJobs__Token e PostgreSQL." }
                $body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
                if ($body.service -ne 'WebChangeRadar.Api' -or $body.status -ne 'ready') { throw 'Health do agendador retornou uma identidade inválida.' }
            } finally { $response.Dispose() }
        } finally { $request.Dispose() }
        [IO.File]::WriteAllText($ReadyFile, 'ready')
    }

    Write-Host "Agendador ativo. Intervalo: $IntervalMinutes minutos. Pressione Ctrl+C para encerrar."
    $nextTick = [DateTimeOffset]::UtcNow
    do {
        if ([DateTimeOffset]::UtcNow -ge $nextTick) {
            $request = [System.Net.Http.HttpRequestMessage]::new('POST', "$apiUrl/internal/jobs/process-due")
            $request.Headers.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $token)
            try {
                $response = $client.SendAsync($request).GetAwaiter().GetResult()
                try {
                    if (-not $response.IsSuccessStatusCode) {
                        Write-Warning "Agendamento retornou HTTP $([int]$response.StatusCode)."
                        if ($Once -or $FailOnError) { throw 'Falha na chamada de processamento do agendador.' }
                    }
                } finally { $response.Dispose() }
            } catch {
                $failure = if ($_.Exception.InnerException) { $_.Exception.InnerException.GetType().Name } else { $_.Exception.GetType().Name }
                Write-Warning "Não foi possível acionar o processamento agendado ($failure)."
                if ($Once -or $FailOnError) { throw 'Falha na chamada de processamento do agendador.' }
            } finally { $request.Dispose() }
            do { $nextTick = $nextTick.AddMinutes($IntervalMinutes) } while ($nextTick -le [DateTimeOffset]::UtcNow)
        }
        if (-not $Once) { Start-Sleep -Seconds 1 }
    } while (-not $Once)
} finally {
    if ($null -ne $client) { $client.Dispose() }
    if ($null -ne $probe) { $probe.Dispose() }
    if ($null -ne $schedulerLock) { $schedulerLock.Dispose() }
    [Console]::OutputEncoding = $previousEncoding
}
