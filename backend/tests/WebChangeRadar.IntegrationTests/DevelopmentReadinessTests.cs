using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;

namespace WebChangeRadar.IntegrationTests;

public sealed class DevelopmentReadinessTests(PostgreSqlFixture database) : IClassFixture<PostgreSqlFixture>
{
    private WebApplicationFactory<Program> CreateFactory(string connection, string environment = "Development", bool render = false) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment(environment);
            builder.ConfigureLogging(logging => logging.ClearProviders());
            builder.ConfigureAppConfiguration((_, configuration) => configuration.AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["ConnectionStrings:DefaultConnection"] = connection,
                    ["InternalJobs:Token"] = "test-readiness-token",
                    ["WEBCHANGE_DEV_SESSION"] = "test-session",
                    ["RENDER"] = render.ToString()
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
    public async Task ProductionReadinessOmitsDevelopmentSessionAndSchedulerProbe()
    {
        using var factory = CreateFactory(database.ConnectionString, "Production");
        using var client = factory.CreateClient();
        using var ready = await client.GetAsync("/health/ready");
        using var jobs = await client.GetAsync("/internal/jobs/health");
        Assert.Equal(HttpStatusCode.OK, ready.StatusCode);
        using var json = JsonDocument.Parse(await ready.Content.ReadAsStringAsync());
        Assert.Equal("ready", json.RootElement.GetProperty("status").GetString());
        Assert.False(json.RootElement.TryGetProperty("session", out _));
        Assert.Equal(HttpStatusCode.NotFound, jobs.StatusCode);
    }

    [Fact]
    public async Task ProductionLivenessRemainsHealthyWithUnavailableDatabase()
    {
        using var factory = CreateFactory("Host=127.0.0.1;Port=1;Database=unused;Username=unused;Timeout=1", "Production")
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
                services.AddSingleton<IDataProtectionProvider>(new EphemeralDataProtectionProvider())));
        using var client = factory.CreateClient();
        for (var attempt = 0; attempt < 3; attempt++)
            Assert.Equal("Healthy", await client.GetStringAsync("/health"));
        using var ready = await client.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, ready.StatusCode);
    }

    [Theory]
    [InlineData(true, HttpStatusCode.OK)]
    [InlineData(false, HttpStatusCode.InternalServerError)]
    public async Task ForwardedHttpsIsAcceptedOnlyOnRender(bool render, HttpStatusCode expected)
    {
        using var factory = CreateFactory(database.ConnectionString, "Production", render);
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("http://localhost"), AllowAutoRedirect = false
        });
        client.DefaultRequestHeaders.Add("X-Forwarded-Proto", "https");
        using var response = await client.GetAsync("/api/auth/csrf");
        Assert.Equal(expected, response.StatusCode);
        if (render)
            Assert.Contains(response.Headers.GetValues("Set-Cookie"), value => value.Contains("secure", StringComparison.OrdinalIgnoreCase));
    }
}
