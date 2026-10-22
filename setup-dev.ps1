#Requires -Version 5.1
[CmdletBinding()]
param([switch]$InstallDependencies)

$ErrorActionPreference = 'Stop'
try {
    if ($env:OS -ne 'Windows_NT') { throw 'Este setup requer Windows. Consulte as instruções manuais no README.' }
    Import-Module (Join-Path $PSScriptRoot 'scripts\DevEnvironment.psm1') -Force -DisableNameChecking
    $paths = Get-DevPaths $PSScriptRoot
    $tools = Assert-DevTools
    Assert-DevFile (Join-Path $paths.Root '.env') 'Copie .env.example para .env e configure PostgreSQL e InternalJobs__Token. O setup nunca sobrescreve .env.'
    $values = Read-DevEnv (Join-Path $paths.Root '.env')
    foreach ($name in @('ConnectionStrings__DefaultConnection', 'InternalJobs__Token')) {
        if ([string]::IsNullOrWhiteSpace((Get-DevSetting $values $name))) { throw "Configure $name no .env ou no ambiente. Nenhum valor secreto será impresso." }
    }
    if ($InstallDependencies -or -not (Test-Path -LiteralPath (Join-Path $paths.Frontend 'node_modules\next\dist\bin\next'))) {
        Push-Location $paths.Frontend
        try {
            & $tools.Npm ci
            if ($LASTEXITCODE -ne 0) { throw 'npm ci falhou. Corrija a instalação antes de iniciar.' }
        } finally { Pop-Location }
    }
    Write-DevMessage 'CHECK' 'Preparando o certificado .NET no repositório do usuário. O Windows pode solicitar confirmação de confiança.'
    & $tools.Dotnet dev-certs https --trust
    if ($LASTEXITCODE -ne 0) { throw 'Não foi possível confiar no certificado .NET. Execute dotnet dev-certs https --trust e aceite a confirmação do Windows.' }
    $null = [IO.Directory]::CreateDirectory($paths.CertificateDirectory)
    # PEM keys must be readable by Node. Restrict the containing directory to this
    # Windows user before exporting anything; never export into the repository.
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
    # Read/persist the DACL only. Set-Acl may try to write audit information
    # (SACL) and request SeSecurityPrivilege on a second, non-admin execution.
    $acl = [IO.Directory]::GetAccessControl($paths.CertificateDirectory, [Security.AccessControl.AccessControlSections]::Access)
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($rule in $acl.GetAccessRules($true, $false, [Security.Principal.SecurityIdentifier])) {
        $acl.RemoveAccessRuleSpecific($rule)
    }
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
    [IO.Directory]::SetAccessControl($paths.CertificateDirectory, $acl)
    $valid = $false
    if ((Test-Path -LiteralPath $paths.Certificate) -and (Test-Path -LiteralPath $paths.Key)) {
        try { Assert-DevCertificates $paths $tools; $valid = $true } catch { }
    }
    if (-not $valid) {
        & $tools.Dotnet dev-certs https --export-path $paths.Certificate --format PEM --no-password
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao exportar o certificado para a pasta privada do usuário.' }
    }
    Assert-DevCertificates $paths $tools
    Write-Host "`nSetup concluído. PostgreSQL deve estar ativo e o banco deve ter as migrations aplicadas."
    Write-Host 'O setup não cria banco nem executa migrations. Inicie com .\start-dev.ps1.' -ForegroundColor Green
} catch {
    Write-Host "[ERRO] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
