$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
Import-Module (Join-Path $root 'scripts\DevEnvironment.psm1') -Force -DisableNameChecking
Initialize-DevProcessType

Describe 'Development configuration' {
    It 'resolves paths from the module when invoked from a different directory' {
        Push-Location $TestDrive
        try { (Get-DevPaths).Root | Should Be $root }
        finally { Pop-Location }
    }
    It 'matches the actual HTTPS launch profile' {
        $urls = @(Get-DevApiUrls (Get-DevPaths))
        ($urls | Where-Object Scheme -eq https).Port | Should Be 7010
        ($urls | Where-Object Scheme -eq http).Port | Should Be 5010
    }
    It 'reads quoted dotenv values, equals signs, BOM and last assignment' {
        $path = Join-Path $TestDrive 'test.env'
        [IO.File]::WriteAllText($path, "# comment`nA=old`nA='new=value'`nB=`" spaced `"`ninvalid key=ignored", [Text.UTF8Encoding]::new($true))
        $values = Read-DevEnv $path
        $values.A | Should Be 'new=value'
        $values.B | Should Be ' spaced '
        $values.Count | Should Be 2
    }
    It 'reports a missing configuration file' {
        { Assert-DevFile (Join-Path $TestDrive 'absent.env') 'Create it.' } | Should Throw 'Arquivo obrigatório ausente'
    }
    It 'reports missing HTTPS setup without changing any certificate store' {
        $paths = [pscustomobject]@{ Certificate = (Join-Path $TestDrive 'absent.pem'); Key = (Join-Path $TestDrive 'absent.key') }
        { Assert-DevCertificates $paths @{} } | Should Throw 'setup-dev.ps1'
    }
    It 'reports a missing executable' {
        { Get-DevTool 'webchange_nonexistent_tool.exe' 'Install it.' } | Should Throw 'Dependência ausente'
    }
    It 'detects a port held by a controlled test listener' {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
        $listener.Start()
        try { { Assert-DevPorts @($listener.LocalEndpoint.Port) } | Should Throw 'ocupada' }
        finally { $listener.Stop() }
    }
    It 'prevents duplicate sessions without deleting another lock' {
        $path = Join-Path $TestDrive 'session.lock'
        $first = Enter-DevLock $path 'Session'
        try { { Enter-DevLock $path 'Session' } | Should Throw 'já está em execução' }
        finally { $first.Dispose() }
        $second = Enter-DevLock $path 'Session'
        $second.Dispose()
    }
    It 'redacts tokens, embedded database passwords and bearer headers' {
        Add-Type -AssemblyName System.Data
        $values = @{ InternalJobs__Token = 'test-token-123'; ConnectionStrings__DefaultConnection = 'Host=localhost;Password=test-password'; Email__BrevoApiKey = 'test-brevo-key' }
        $secrets = Get-DevRedactions $values
        $text = Protect-DevText 'test-token-123 test-password test-brevo-key Bearer other-value' $secrets
        $text | Should Not Match 'test-token-123|test-password|test-brevo-key|other-value'
    }
    It 'distinguishes certificate failures from connection failures' {
        (Test-DevTlsFailure ([Security.Authentication.AuthenticationException]::new('TLS'))) | Should Be $true
        (Test-DevTlsFailure ([Net.Sockets.SocketException]::new())) | Should Be $false
    }
}

InModuleScope DevEnvironment {
    Describe 'Readiness and orchestration' {
        BeforeEach {
            $script:context = [pscustomobject]@{ Session = [pscustomobject]@{ Cancelled = $false }; Processes = @{}; Secrets = @() }
            Mock Show-DevLogs { }
            Mock Write-DevMessage { }
        }
        It 'bounds readiness attempts and times out without launching downstream services' {
            { Wait-DevReady $context 'API' { $false } 1 } | Should Throw 'timeout'
        }
        It 'rejects an unrelated HTTP 200 response' {
            $content = [pscustomobject]@{}
            $content | Add-Member ScriptMethod ReadAsStringAsync { [Threading.Tasks.Task]::FromResult('{"service":"Other","status":"ready","session":"expected"}') }
            $response = [pscustomobject]@{ IsSuccessStatusCode = $true; Content = $content }
            $response | Add-Member ScriptMethod Dispose { }
            $script:response = $response
            $client = [pscustomobject]@{}
            $client | Add-Member ScriptMethod GetAsync { [Threading.Tasks.Task]::FromResult($script:response) }
            (Test-DevApiReady $client 'https://localhost' 'expected') | Should Be $false
        }
        It 'accepts only the API session started by this invocation' {
            $content = [pscustomobject]@{}
            $content | Add-Member ScriptMethod ReadAsStringAsync { [Threading.Tasks.Task]::FromResult('{"service":"WebChangeRadar.Api","status":"ready","session":"expected"}') }
            $script:response = [pscustomobject]@{ IsSuccessStatusCode = $true; Content = $content }
            $script:response | Add-Member ScriptMethod Dispose { }
            $client = [pscustomobject]@{}
            $client | Add-Member ScriptMethod GetAsync { [Threading.Tasks.Task]::FromResult($script:response) }
            (Test-DevApiReady $client 'https://localhost' 'expected') | Should Be $true
            (Test-DevApiReady $client 'https://localhost' 'other-session') | Should Be $false
        }
        It 'stops readiness immediately on a certificate error' {
            { Wait-DevReady $context 'API' { throw [Security.Authentication.AuthenticationException]::new('bad cert') } 10 } | Should Throw 'certificado HTTPS'
        }
        It 'detects API, WEB and JOBS exits after startup' {
            foreach ($name in @('API', 'WEB', 'JOBS')) {
                $context.Processes = @{ $name = [pscustomobject]@{ HasExited = $true; ExitCode = 7 } }
                { Assert-DevRunning $context } | Should Throw "$name encerrou inesperadamente"
            }
        }
        It 'recognizes cancellation during startup and monitoring' {
            $context.Session.Cancelled = $true
            { Wait-DevReady $context 'API' { $true } 10 } | Should Throw 'Encerramento solicitado'
            { Assert-DevRunning $context } | Should Throw 'Encerramento solicitado'
        }
    }

    Describe 'Startup sequencing and partial failure cleanup' {
        BeforeEach {
            $script:events = [Collections.Generic.List[string]]::new()
            $script:failureLabel = ''
            $script:childEnvironments = @{}
            $session = [pscustomobject]@{ Cancelled = $false; Disposed = $false }
            $session | Add-Member ScriptMethod Dispose { $this.Disposed = $true }
            $script:context = [pscustomobject]@{ Session = $session; Processes = @{}; Secrets = @() }
            $script:paths = Get-DevPaths
            $script:tools = @{ Dotnet = 'dotnet.exe'; Node = 'node.exe'; PowerShell = 'powershell.exe' }
            Mock Show-DevLogs { }
            Mock Write-DevMessage { }
            Mock Wait-DevCommand { $script:events.Add('Preflight') }
            Mock New-DevHttpClient { $client = [pscustomobject]@{}; $client | Add-Member ScriptMethod Dispose { }; return $client }
            Mock Start-DevProcess {
                param($Context, $Service, $Executable, $Arguments, $Directory, $Environment)
                $script:events.Add("Start:$Service")
                $script:childEnvironments[$Service] = $Environment
                $process = [pscustomobject]@{ HasExited = $false }
                $process | Add-Member ScriptMethod WaitForExit { return $true }
                $Context.Processes[$Service] = $process
            }
            Mock Wait-DevReady {
                param($Context, $Label)
                $script:events.Add("Ready:$Label")
                if ($script:failureLabel -and $Label.StartsWith($script:failureLabel)) { throw "Controlled failure: $Label" }
            }
            Mock Assert-DevRunning { throw [OperationCanceledException]::new('Controlled stop after readiness') }
        }
        It 'requires preflight, API readiness, frontend page, proxy and scheduler in order' {
            { Invoke-DevServices $context $paths $tools @([uri]'https://localhost:7010') } | Should Throw 'Controlled stop'
            ($events -join '|') | Should Be 'Preflight|Preflight|Start:API|Ready:API|Start:WEB|Ready:WEB (página HTTPS)|Ready:WEB (proxy HTTPS para API)|Start:JOBS|Ready:JOBS'
            $context.Session.Disposed | Should Be $true
            $childEnvironments.WEB.API_ORIGIN | Should Be 'https://localhost:7010'
            $childEnvironments.API.WEBCHANGE_DEV_SESSION.Length | Should Be 32
            $childEnvironments.API.ContainsKey('NODE_OPTIONS') | Should Be $false
        }
        It 'stops the sequence and closes its job when the API does not become ready' {
            $script:failureLabel = 'API'
            { Invoke-DevServices $context $paths $tools @([uri]'https://localhost:7010') } | Should Throw 'Controlled failure'
            ($events -join '|') | Should Not Match 'Start:WEB|Start:JOBS'
            $context.Session.Disposed | Should Be $true
        }
        It 'cleans up after frontend startup failure without launching the scheduler' {
            $script:failureLabel = 'WEB'
            { Invoke-DevServices $context $paths $tools @([uri]'https://localhost:7010') } | Should Throw 'Controlled failure'
            ($events -join '|') | Should Not Match 'Start:JOBS'
            $context.Session.Disposed | Should Be $true
        }
        It 'cleans up API and frontend after scheduler startup failure' {
            $script:failureLabel = 'JOBS'
            { Invoke-DevServices $context $paths $tools @([uri]'https://localhost:7010') } | Should Throw 'Controlled failure'
            ($events -join '|') | Should Match 'Start:API.*Start:WEB.*Start:JOBS'
            $context.Session.Disposed | Should Be $true
        }
    }
}

Describe 'Windows process ownership (controlled helpers only)' {
    BeforeEach {
        # Keep native child I/O inside the repository's writable sandbox too.
        $TestDrive = Join-Path $root ("TestResults\dev-" + [guid]::NewGuid().ToString('N'))
        $null = [IO.Directory]::CreateDirectory($TestDrive)
        $session = [WebChangeRadar.Development.ProcessSession]::new()
        $context = [pscustomobject]@{ Session = $session; Processes = @{}; Secrets = @() }
        $childScript = Join-Path $root 'tests\dev\fixtures\Child.ps1'
        $powershell = Join-Path $PSHOME 'powershell.exe'
    }
    AfterEach {
        Stop-DevSession $context
        # Non-recursive cleanup of the directory created by this test only.
        foreach ($file in [IO.Directory]::GetFiles($TestDrive)) { [IO.File]::Delete($file) }
        [IO.Directory]::Delete($TestDrive)
    }

    It 'applies environment only to children and preserves argument quoting and working directory' {
        $ready = Join-Path $TestDrive 'environment.txt'
        $null = Start-DevProcess $context 'TEST' $powershell @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $childScript, '-Mode', 'Environment', '-ReadyFile', $ready) $TestDrive @{ WEBCHANGE_TEST_CHILD = 'isolated'; API_ORIGIN = 'https://localhost:7010' }
        Wait-DevReady $context 'helper' { Test-Path $ready } 10
        (Get-Content -LiteralPath $ready -Raw) | Should Be "isolated|https://localhost:7010|$TestDrive"
        $env:WEBCHANGE_TEST_CHILD | Should BeNullOrEmpty
        [WebChangeRadar.Development.ProcessSession]::Quote('a b\') | Should Be '"a b\\"'
        [WebChangeRadar.Development.ProcessSession]::Quote('a"b') | Should Be '"a\"b"'
    }
    It 'captures stdout and stderr without PowerShell event callbacks' {
        $null = Start-DevProcess $context 'TEST' $powershell @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $childScript, '-Mode', 'Emit', '-Value', 'a value with spaces') $TestDrive
        $lines = [Collections.Generic.List[string]]::new()
        $timer = [Diagnostics.Stopwatch]::StartNew()
        do {
            $line = $session.TakeLog()
            if ($line) { $lines.Add($line.Text) } else { Start-Sleep -Milliseconds 50 }
        } while (($lines -join ' ') -notmatch 'controlled stderr' -and $timer.Elapsed.TotalSeconds -lt 10)
        ($lines -join ' ') | Should Match 'a value with spaces'
        ($lines -join ' ') | Should Match 'controlled stderr'
    }
    It 'kills descendants even after their immediate parent has exited' {
        $ready = Join-Path $TestDrive 'descendant.pid'
        $process = Start-DevProcess $context 'TEST' $powershell @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $childScript, '-Mode', 'ExitAfterSpawn', '-ReadyFile', $ready) $TestDrive
        $process.WaitForExit(10000) | Should Be $true
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (-not (Test-Path $ready) -and $timer.Elapsed.TotalSeconds -lt 10) { Start-Sleep -Milliseconds 50 }
        Test-Path $ready | Should Be $true
        $descendant = [Diagnostics.Process]::GetProcessById([int](Get-Content $ready))
        try { $session.Dispose(); $descendant.WaitForExit(5000) | Should Be $true }
        finally { $descendant.Dispose() }
    }
    It 'cleans up a running child after another component fails' {
        $running = Start-DevProcess $context 'API' $powershell @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $childScript) $TestDrive
        $failure = Start-DevProcess $context 'WEB' $powershell @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $childScript, '-Mode', 'Exit') $TestDrive
        $null = $failure.WaitForExit(10000)
        { Assert-DevRunning $context } | Should Throw 'WEB encerrou inesperadamente'
        $session.Dispose()
        $running.WaitForExit(5000) | Should Be $true
    }
    It 'leaves a controlled process in another session alive' {
        $other = [WebChangeRadar.Development.ProcessSession]::new()
        $process = $other.Start('OTHER', $powershell, @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $childScript), $TestDrive, @{})
        try { $session.Dispose(); $process.HasExited | Should Be $false }
        finally { $other.Dispose(); $null = $process.WaitForExit(5000); $process.Dispose() }
    }
    It 'cleans up children when cancellation is requested during readiness' {
        $running = Start-DevProcess $context 'API' $powershell @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $childScript) $TestDrive
        $session.Cancelled = $true
        { Wait-DevReady $context 'API' { $false } 10 } | Should Throw 'Encerramento solicitado'
        $session.Dispose()
        $running.WaitForExit(5000) | Should Be $true
    }
}
