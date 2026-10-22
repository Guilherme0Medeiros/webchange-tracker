using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Xunit;

namespace WebChangeRadar.IntegrationTests;

public sealed class DevelopmentReadinessTests(PostgreSqlFixture database) : IClassFixture<PostgreSqlFixture>
{
    private WebApplicationFactory<Program> CreateFactory(string connection, string environment = "Development") =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment(environment);
            builder.ConfigureAppConfiguration((_, configuration) => configuration.AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["ConnectionStrings:DefaultConnection"] = connection,
                    ["InternalJobs:Token"] = "test-readiness-token",
                    ["WEBCHANGE_DEV_SESSION"] = "test-session"
                }));
        });

    [Fact]
    public async Task ReadyIdentifiesSessionAndMigratedDatabaseWithoutAuthentication()
    {
        using var factory = CreateFactory(database.ConnectionString);
        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal("WebChangeRadar.Api", json.RootElement.GetProperty("service").GetString());
        Assert.Equal("ready", json.RootElement.GetProperty("status").GetString());
        Assert.Equal("test-session", json.RootElement.GetProperty("session").GetString());
        Assert.Equal(3, json.RootElement.EnumerateObject().Count());
    }

    [Fact]
    public async Task UnavailableDatabaseReturnsSafe503WhileLivenessStaysHealthy()
    {
        using var factory = CreateFactory("Host=127.0.0.1;Port=1;Database=unused;Username=unused;Password=hidden-password;Timeout=1");
        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        var text = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("hidden-password", text);
        Assert.DoesNotContain("ConnectionStrings", text);
        Assert.Equal("Healthy", await client.GetStringAsync("/health"));
    }

    [Fact]
    public async Task DatabaseWithoutMigrationsIsNotReady()
    {
        var connection = new NpgsqlConnectionStringBuilder(database.ConnectionString)
        {
            SearchPath = $"unmigrated_{Guid.NewGuid():N}"
        };
        using var factory = CreateFactory(connection.ConnectionString);
        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
    }

    [Fact]
    public async Task SchedulerHealthValidatesTokenWithoutProcessingWork()
    {
        using var factory = CreateFactory(database.ConnectionString);
        using var client = factory.CreateClient();
        using var denied = await client.GetAsync("/internal/jobs/health");
        Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "wrong-token");
        using var wrongToken = await client.GetAsync("/internal/jobs/health");
        Assert.Equal(HttpStatusCode.Unauthorized, wrongToken.StatusCode);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "test-readiness-token");
        using var allowed = await client.GetAsync("/internal/jobs/health");
        Assert.Equal(HttpStatusCode.OK, allowed.StatusCode);
        Assert.DoesNotContain("test-readiness-token", await allowed.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task DevelopmentProbesAreNotMappedInProduction()
    {
        using var factory = CreateFactory(database.ConnectionString, "Production");
        using var client = factory.CreateClient();
        using var ready = await client.GetAsync("/health/ready");
        using var jobs = await client.GetAsync("/internal/jobs/health");
        Assert.Equal(HttpStatusCode.NotFound, ready.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, jobs.StatusCode);
    }
}
