using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using WebChangeRadar.Api.Data;
using WebChangeRadar.Api.Features.Demo;
using Xunit;

namespace WebChangeRadar.IntegrationTests;

public sealed class DemoEndpointTests(PostgreSqlFixture database, WebApplicationFactory<Program> baseFactory)
    : IClassFixture<PostgreSqlFixture>, IClassFixture<WebApplicationFactory<Program>>
{
    [PostgreSqlFact]
    public async Task GuestEntryRequiresCsrfAndCreatesIsolatedExamplesWithoutCredentials()
    {
        using var factory = Factory();
        using var first = Client(factory);
        using var second = Client(factory);
        Assert.Equal(HttpStatusCode.BadRequest, (await first.PostAsync("/api/auth/demo", null)).StatusCode);
        var firstUser = await Start(first);
        var secondUser = await Start(second);
        Assert.NotEqual(firstUser.GetProperty("id").GetString(), secondUser.GetProperty("id").GetString());
        Assert.True(firstUser.GetProperty("isDemo").GetBoolean());
        var me = await first.GetFromJsonAsync<JsonElement>("/api/auth/me");
        Assert.True(me.GetProperty("isDemo").GetBoolean());
        var monitors = await first.GetFromJsonAsync<JsonElement>("/api/monitors");
        Assert.Equal(2, monitors.GetProperty("totalCount").GetInt32());
        var example = monitors.GetProperty("items").EnumerateArray().First();
        var id = example.GetProperty("id").GetGuid();
        Assert.True(example.GetProperty("isDemoExample").GetBoolean());
        Assert.Equal(HttpStatusCode.NotFound, (await second.GetAsync($"/api/monitors/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await second.GetAsync($"/api/demo/pages/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Post(second, $"/api/demo/monitors/{id}/advance")).StatusCode);
        var page = await first.GetStringAsync($"/api/demo/pages/{id}");
        Assert.Contains("CONCURSO FICTÍCIO PARA DEMONSTRAÇÃO", page);
        await using var db = database.CreateContext();
        var user = await db.Users.SingleAsync(x => x.Id == firstUser.GetProperty("id").GetString());
        Assert.Null(user.PasswordHash);
        Assert.EndsWith("@demo.invalid", user.Email);
        Assert.False(user.EmailConfirmed);
        Assert.InRange(user.DemoExpiresAt!.Value, DateTime.UtcNow.AddMinutes(115), DateTime.UtcNow.AddMinutes(121));
        Assert.Equal(0, await db.EmailOutbox.CountAsync(x => x.UserId == user.Id));
        var resumed = await Post(first, "/api/auth/demo");
        Assert.Equal(user.Id, (await resumed.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString());
    }

    [PostgreSqlFact]
    public async Task ControlledChangeUsesNormalHistoryAndNotificationsWithoutSendingEmail()
    {
        using var factory = Factory();
        using var client = Client(factory);
        var user = await Start(client);
        var monitors = await client.GetFromJsonAsync<JsonElement>("/api/monitors");
        var example = monitors.GetProperty("items").EnumerateArray().Single(x => x.GetProperty("status").GetString() == "active");
        var id = example.GetProperty("id").GetGuid();
        // Defense in depth: even inconsistent demo records must never enqueue mail.
        await using (var setup = database.CreateContext())
        {
            (await setup.Users.SingleAsync(x => x.Id == user.GetProperty("id").GetString())).EmailConfirmed = true;
            (await setup.Monitors.SingleAsync(x => x.Id == id)).EmailAlertsEnabled = true;
            await setup.SaveChangesAsync();
        }
        var response = await Post(client, $"/api/demo/monitors/{id}/advance");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var changeId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("changeId").GetGuid();
        var change = await client.GetFromJsonAsync<JsonElement>($"/api/changes/{changeId}");
        Assert.Contains("Prazo de inscrição: até 06/02/2027", change.GetProperty("oldText").GetString());
        Assert.Contains("Prazo de inscrição: até 11/02/2027", change.GetProperty("newText").GetString());
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Post(client, $"/api/demo/monitors/{id}/advance")).StatusCode);
        await using var db = database.CreateContext();
        Assert.Equal(3, await db.Snapshots.CountAsync(x => x.MonitorId == id));
        Assert.Equal(2, await db.ChangeEvents.CountAsync(x => x.MonitorId == id));
        Assert.Equal(2, await db.Notifications.CountAsync(x => x.UserId == user.GetProperty("id").GetString()));
        Assert.Equal(0, await db.EmailOutbox.CountAsync(x => x.UserId == user.GetProperty("id").GetString()));
        Assert.True((await client.GetFromJsonAsync<JsonElement>("/api/notifications/email-status")).GetProperty("available").ValueKind == JsonValueKind.False);
    }

    [PostgreSqlFact]
    public async Task DemoCannotEnableEmailAndCanCreateOwnMonitorAndPauseExamples()
    {
        using var factory = Factory();
        using var client = Client(factory);
        await Start(client);
        var input = new { name = "Minha página", url = "https://example.com", intervalMinutes = 60, emailAlertsEnabled = true };
        Assert.Equal(HttpStatusCode.Forbidden, (await Post(client, "/api/monitors", input)).StatusCode);
        var created = await Post(client, "/api/monitors", new { input.name, input.url, input.intervalMinutes });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var ownId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(client, HttpMethod.Put, $"/api/monitors/{ownId}", input)).StatusCode);
        var monitors = await client.GetFromJsonAsync<JsonElement>("/api/monitors");
        var exampleId = monitors.GetProperty("items").EnumerateArray().First(x => x.GetProperty("isDemoExample").GetBoolean()).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.Conflict, (await Send(client, HttpMethod.Put, $"/api/monitors/{exampleId}",
            new { input.name, input.url, input.intervalMinutes })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Send(client, HttpMethod.Patch, $"/api/monitors/{exampleId}/status", new { status = "paused" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Post(client, $"/api/demo/monitors/{exampleId}/advance")).StatusCode);
    }

    [PostgreSqlFact]
    public async Task ExpiredSessionIsRejectedBeforeCleanupAndNormalAccountIsNotReplaced()
    {
        using var factory = Factory();
        using var guest = Client(factory);
        var user = await Start(guest);
        await using (var db = database.CreateContext())
        {
            (await db.Users.SingleAsync(x => x.Id == user.GetProperty("id").GetString())).DemoExpiresAt = DateTime.UtcNow.AddSeconds(-1);
            await db.SaveChangesAsync();
        }
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/monitors")).StatusCode);
        using var normal = Client(factory);
        var response = await Post(normal, "/api/auth/register", new { email = "normal-demo-test@example.test", password = "SecurePassword123!" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var normalUser = await response.Content.ReadFromJsonAsync<JsonElement>();
        var demoEntry = await Post(normal, "/api/auth/demo");
        var sameUser = await demoEntry.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(normalUser.GetProperty("id").GetString(), sameUser.GetProperty("id").GetString());
        Assert.False(sameUser.GetProperty("isDemo").GetBoolean());
    }

    [PostgreSqlFact]
    public async Task CleanupDeletesExpiredGuestHistoryAndPreservesActiveGuestsAndNormalAccounts()
    {
        using var factory = Factory();
        using var expired = Client(factory);
        using var active = Client(factory);
        var expiredUser = await Start(expired);
        var activeUser = await Start(active);
        var expiredId = expiredUser.GetProperty("id").GetString()!;
        await using (var db = database.CreateContext())
        {
            (await db.Users.SingleAsync(x => x.Id == expiredId)).DemoExpiresAt = DateTime.UtcNow.AddMinutes(-1);
            db.Users.Add(new ApplicationUser { Id = "normal-account", UserName = "normal" });
            await db.SaveChangesAsync();
        }
        using (var request = new HttpRequestMessage(HttpMethod.Post, "/internal/jobs/process-due"))
        {
            request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", "demo-cleanup-token");
            using var response = await active.SendAsync(request);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.True((await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("demosRemoved").GetInt32() >= 1);
        }
        await using (var db = database.CreateContext())
        {
            Assert.False(await db.Users.AnyAsync(x => x.Id == expiredId));
            Assert.False(await db.Monitors.AnyAsync(x => x.UserId == expiredId));
            Assert.False(await db.Notifications.AnyAsync(x => x.UserId == expiredId));
            Assert.True(await db.Users.AnyAsync(x => x.Id == activeUser.GetProperty("id").GetString()));
            Assert.True(await db.Users.AnyAsync(x => x.Id == "normal-account"));
        }
        Assert.Equal(HttpStatusCode.Unauthorized, (await expired.GetAsync("/api/auth/me")).StatusCode);
    }

    private WebApplicationFactory<Program> Factory() => baseFactory.WithWebHostBuilder(builder =>
        builder.UseEnvironment("Testing").ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(
            new Dictionary<string, string?> { ["ConnectionStrings:DefaultConnection"] = database.ConnectionString,
                ["InternalJobs:Token"] = "demo-cleanup-token" }))
        .ConfigureTestServices(services => services.AddSingleton<IDataProtectionProvider>(new EphemeralDataProtectionProvider()))
        .ConfigureLogging(logging => logging.ClearProviders().AddConsole().SetMinimumLevel(LogLevel.Warning)));

    private static HttpClient Client(WebApplicationFactory<Program> factory) => factory.CreateClient(
        new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });

    private static async Task<JsonElement> Start(HttpClient client)
    {
        var response = await Post(client, "/api/auth/demo");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static Task<HttpResponseMessage> Post(HttpClient client, string path, object? body = null) =>
        Send(client, HttpMethod.Post, path, body ?? new { });

    private static async Task<HttpResponseMessage> Send(HttpClient client, HttpMethod method, string path, object body)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/auth/csrf");
        var request = new HttpRequestMessage(method, path) { Content = JsonContent.Create(body) };
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("requestToken").GetString());
        return await client.SendAsync(request);
    }
}
