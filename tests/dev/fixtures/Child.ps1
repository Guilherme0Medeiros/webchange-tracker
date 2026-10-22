param([string]$Mode = 'Idle', [string]$ReadyFile, [string]$Value)
$ErrorActionPreference = 'Stop'
if ($Mode -eq 'Exit') { Write-Output 'controlled failure'; exit 7 }
if ($Mode -eq 'Emit') { Write-Output $Value; [Console]::Error.WriteLine('controlled stderr') }
if ($Mode -eq 'Spawn') {
    $script = "[IO.File]::WriteAllText('$($ReadyFile.Replace("'", "''"))', [string]`$PID); Start-Sleep -Seconds 120"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
    $null = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList @('-NoProfile', '-EncodedCommand', $encoded) -WindowStyle Hidden -PassThru
}
if ($Mode -eq 'Environment') {
    [IO.File]::WriteAllText($ReadyFile, "$env:WEBCHANGE_TEST_CHILD|$env:API_ORIGIN|$((Get-Location).Path)")
}
if ($Mode -eq 'ExitAfterSpawn') {
    $script = "[IO.File]::WriteAllText('$($ReadyFile.Replace("'", "''"))', [string]`$PID); Start-Sleep -Seconds 120"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
    $null = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList @('-NoProfile', '-EncodedCommand', $encoded) -WindowStyle Hidden -PassThru
    exit 0
}
Start-Sleep -Seconds 120
