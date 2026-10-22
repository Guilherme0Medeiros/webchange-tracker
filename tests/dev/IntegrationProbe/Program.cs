using System.Diagnostics;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using WebChangeRadar.Api.Configuration;
using WebChangeRadar.Api.Data;

// Opt-in real Windows integration. Uses an EMPTY disposable schema in the TEST
// database. No existing monitors, SMTP delivery, public websites or production DB.
if (!OperatingSystem.IsWindows()) throw new InvalidOperationException("Windows is required.");
var root = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../../../"));
Directory.SetCurrentDirectory(root);
var testConnection = LocalEnvFile.GetValue("WEBCHANGE_TEST_CONNECTION")
    ?? throw new InvalidOperationException("Configure WEBCHANGE_TEST_CONNECTION.");
var test = new NpgsqlConnectionStringBuilder(testConnection);
var development = new NpgsqlConnectionStringBuilder(LocalEnvFile.GetValue("ConnectionStrings__DefaultConnection"));
if (string.IsNullOrWhiteSpace(test.Database) || string.Equals(test.Database, development.Database, StringComparison.OrdinalIgnoreCase))
    throw new InvalidOperationException("Test and development databases must have different names.");
var schema = $"dev_e2e_{Guid.NewGuid():N}";
test.SearchPath = schema;
test.Pooling = false;
var token = Guid.NewGuid().ToString("N");
Process? process = null;
var ready = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
var stopped = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
Console.CancelKeyPress += (_, e) => { e.Cancel = true; stopped.TrySetResult(); };
try
{
    await using (var connection = new NpgsqlConnection(testConnection))
    {
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand($"CREATE SCHEMA \"{schema}\"", connection);
        await command.ExecuteNonQueryAsync();
    }
    await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(test.ConnectionString).Options);
    await db.Database.MigrateAsync();
    var start = new ProcessStartInfo("powershell.exe")
    {
        WorkingDirectory = root, UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true,
        CreateNoWindow = !args.Contains("--ctrl-c")
    };
    foreach (var argument in new[] { "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", Path.Combine(root, "start-dev.ps1") })
        start.ArgumentList.Add(argument);
    start.Environment["ConnectionStrings__DefaultConnection"] = test.ConnectionString;
    start.Environment["InternalJobs__Token"] = token;
    start.Environment["Email__Mode"] = "File";
    start.Environment["Email__FileDirectory"] = Path.Combine(root, "TestResults", schema);
    process = new Process { StartInfo = start, EnableRaisingEvents = true };
    void Log(object sender, DataReceivedEventArgs e)
    {
        if (e.Data is null) return;
        Console.WriteLine(e.Data.Replace(test.ConnectionString, "[CONNECTION]").Replace(token, "[TOKEN]"));
        if (e.Data.Contains("AMBIENTE PRONTO")) ready.TrySetResult();
    }
    process.OutputDataReceived += Log;
    process.ErrorDataReceived += Log;
    process.Exited += (_, _) => ready.TrySetException(new InvalidOperationException("Orchestrator exited before validation."));
    process.Start();
    process.BeginOutputReadLine();
    process.BeginErrorReadLine();
    await ready.Task.WaitAsync(TimeSpan.FromMinutes(4));
    using var client = new HttpClient(new HttpClientHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(10) };
    var profile = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(root, "backend/src/WebChangeRadar.Api/Properties/launchSettings.json")));
    var api = profile.RootElement.GetProperty("profiles").GetProperty("https").GetProperty("applicationUrl")
        .GetString()!.Split(';').First(url => url.StartsWith("https:"));
    var direct = await client.GetStringAsync($"{api}/health/ready");
    var proxy = await client.GetStringAsync("https://localhost:3000/api/dev/ready");
    if (direct != proxy) throw new InvalidOperationException("Proxy did not reach this API session.");
    var page = await client.GetStringAsync("https://localhost:3000/login");
    if (!page.Contains("WebChange Radar")) throw new InvalidOperationException("Frontend page unavailable.");
    using var csrf = JsonDocument.Parse(await client.GetStringAsync("https://localhost:3000/api/auth/csrf"));
    if (string.IsNullOrWhiteSpace(csrf.RootElement.GetProperty("requestToken").GetString())) throw new InvalidOperationException("CSRF proxy failed.");
    using var request = new HttpRequestMessage(HttpMethod.Get, $"{api}/internal/jobs/health");
    request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
    using var response = await client.SendAsync(request);
    response.EnsureSuccessStatusCode();
    // POST is harmless in this isolated empty schema and verifies the existing worker.
    using var tick = new HttpRequestMessage(HttpMethod.Post, $"{api}/internal/jobs/process-due");
    tick.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
    using var result = await client.SendAsync(tick);
    result.EnsureSuccessStatusCode();
    using var counts = JsonDocument.Parse(await result.Content.ReadAsStringAsync());
    if (counts.RootElement.GetProperty("processed").GetInt32() != 0 || counts.RootElement.GetProperty("emailsProcessed").GetInt32() != 0)
        throw new InvalidOperationException("Empty schema unexpectedly contained work.");
    Console.WriteLine("E2E: API, frontend HTTPS, proxy, CSRF and authenticated scheduler verified (zero jobs/emails).");
    if (args.Contains("--ctrl-c"))
    {
        Console.WriteLine("E2E: Press Ctrl+C now to verify normal shutdown.");
        await stopped.Task.WaitAsync(TimeSpan.FromMinutes(3));
        await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(15));
    }
    else
    {
        // Verifies kernel cleanup even if PowerShell cannot execute its finally.
        process.Kill();
        await process.WaitForExitAsync();
    }
    foreach (var port in new[] { 3000 }.Concat(profile.RootElement.GetProperty("profiles").GetProperty("https")
        .GetProperty("applicationUrl").GetString()!.Split(';').Select(url => new Uri(url).Port)))
    {
        var timer = Stopwatch.StartNew();
        while (System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(endpoint => endpoint.Port == port))
        {
            if (timer.Elapsed > TimeSpan.FromSeconds(10)) throw new InvalidOperationException($"Port {port} remained occupied.");
            await Task.Delay(100);
        }
    }
    Console.WriteLine("E2E: all service ports released.");
}
finally
{
    if (process is not null)
    {
        if (!process.HasExited) { process.Kill(); await process.WaitForExitAsync(); }
        process.Dispose();
    }
    await using var connection = new NpgsqlConnection(testConnection);
    await connection.OpenAsync();
    await using var cleanup = new NpgsqlCommand($"DROP SCHEMA IF EXISTS \"{schema}\" CASCADE", connection);
    await cleanup.ExecuteNonQueryAsync();
    Console.WriteLine("E2E: disposable test schema removed.");
}
