#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateRange(1, 65535)][int]$FrontendPort = 3000,
    [ValidateRange(1, 600)][int]$TimeoutSeconds = 120
)

$ErrorActionPreference = 'Stop'
$previousEncoding = [Console]::OutputEncoding
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$context = $null
$sessionLock = $null
$exitCode = 0
try {
    if ($env:OS -ne 'Windows_NT') { throw 'Este inicializador requer Windows e Windows PowerShell 5.1. Consulte o README para execução manual.' }
    Import-Module (Join-Path $PSScriptRoot 'scripts\DevEnvironment.psm1') -Force -DisableNameChecking
    $paths = Get-DevPaths $PSScriptRoot
    Write-Host "`nWEBCHANGE RADAR - DEVELOPMENT`n" -ForegroundColor Green
    $sessionLock = Enter-DevLock $paths.SessionLock 'O ambiente integrado'
    $probeLock = Enter-DevLock $paths.SchedulerLock 'O agendador'
    $probeLock.Dispose()
    $tools = Assert-DevTools
    Assert-DevFile (Join-Path $paths.Root '.env') 'Copie .env.example para .env e configure seus valores locais.'
    Assert-DevFile (Join-Path $paths.Frontend 'node_modules\next\dist\bin\next') 'Execute .\setup-dev.ps1 -InstallDependencies ou npm.cmd ci em frontend.'
    Assert-DevFile (Join-Path $paths.Frontend 'package.json') 'Restaure os arquivos do frontend.'
    $values = Read-DevEnv (Join-Path $paths.Root '.env')
    if ([string]::IsNullOrWhiteSpace((Get-DevSetting $values 'InternalJobs__Token'))) { throw 'Configure InternalJobs__Token no .env ou no ambiente. O valor não será impresso.' }
    $urls = Get-DevApiUrls $paths
    $ports = @($urls | ForEach-Object { $_.Port }) + $FrontendPort
    if (($ports | Select-Object -Unique).Count -ne $ports.Count) { throw 'As portas do backend e do frontend devem ser distintas.' }
    Assert-DevPorts $ports
    Assert-DevCertificates $paths $tools
    Initialize-DevProcessType
    $context = [pscustomobject]@{
        Session = [WebChangeRadar.Development.ProcessSession]::new()
        Processes = @{}
        Secrets = @(Get-DevRedactions $values)
    }
    Invoke-DevServices $context $paths $tools $urls $FrontendPort $TimeoutSeconds
} catch [OperationCanceledException] {
    Write-Host "`nEncerramento solicitado."
} catch {
    $exitCode = 1
    $message = $_.Exception.Message
    if ($null -ne $context) { $message = Protect-DevText $message $context.Secrets }
    Write-Host "[ERRO] $message" -ForegroundColor Red
} finally {
    if ($null -ne $context) { Stop-DevSession $context }
    if ($null -ne $sessionLock) { $sessionLock.Dispose() }
    [Console]::OutputEncoding = $previousEncoding
}
exit $exitCode
