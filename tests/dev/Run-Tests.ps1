#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
# Windows includes Pester 3.4. Tests deliberately support its API; no install required.
Import-Module Pester -MinimumVersion 3.4 -MaximumVersion 4.99 -ErrorAction Stop
$result = Invoke-Pester -Script (Join-Path $PSScriptRoot 'DevEnvironment.Tests.ps1') -PassThru
if ($result.FailedCount -gt 0) { exit 1 }
