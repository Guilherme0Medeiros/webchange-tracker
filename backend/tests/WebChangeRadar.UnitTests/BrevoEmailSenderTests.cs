using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using WebChangeRadar.Api.Features.Notifications;
using Xunit;

namespace WebChangeRadar.UnitTests;

public sealed class BrevoEmailSenderTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task SendsConfirmationAndChangeWithAuthenticatedEscapedPayload(bool confirmation)
    {
        var handler = new RecordingHandler(HttpStatusCode.Created);
        var sender = Create(handler);
        Assert.True(sender.IsConfigured);
        var id = Guid.NewGuid();
        if (confirmation)
            await sender.SendConfirmationAsync("user@example.test", "https://radar.test/confirm?a=1&token=secret", default);
        else
            await sender.SendAsync(new("user@example.test", "Concurso <script>\r\nTeste", "https://example.test",
                id, DateTime.UtcNow), default);
        Assert.Equal("https://api.brevo.com/v3/smtp/email", handler.Url);
        Assert.Equal("test-api-key", handler.Key);
        using var json = JsonDocument.Parse(handler.Body!);
        var root = json.RootElement;
        Assert.Equal("alerts@example.test", root.GetProperty("sender").GetProperty("email").GetString());
        Assert.Equal("Radar", root.GetProperty("sender").GetProperty("name").GetString());
        Assert.Equal("user@example.test", root.GetProperty("to")[0].GetProperty("email").GetString());
        var html = root.GetProperty("htmlContent").GetString()!;
        if (confirmation) Assert.Contains("&amp;token=secret", html);
        else
        {
            Assert.Contains("&lt;script&gt;", html);
            Assert.Contains($"https://radar.test/changes/{id}", html);
            Assert.DoesNotContain("\n", root.GetProperty("subject").GetString()!);
        }
        Assert.NotEmpty(root.GetProperty("textContent").GetString()!);
    }

    [Theory]
    [InlineData(400)]
    [InlineData(401)]
    [InlineData(429)]
    [InlineData(500)]
    public async Task ProviderFailuresPropagateWithoutLeakingResponse(int status)
    {
        var sender = Create(new RecordingHandler((HttpStatusCode)status));
        var error = await Assert.ThrowsAsync<HttpRequestException>(() =>
            sender.SendConfirmationAsync("user@example.test", "https://radar.test/confirm", default));
        Assert.Equal((HttpStatusCode)status, error.StatusCode);
        Assert.Equal("brevo_delivery_failed", error.Message);
    }

    [Theory]
    [InlineData("Email:BrevoApiKey", "")]
    [InlineData("Email:From", "invalid")]
    [InlineData("Email:PublicBaseUrl", "http://radar.test")]
    public async Task IncompleteConfigurationDoesNotCallProvider(string key, string value)
    {
        var handler = new RecordingHandler(HttpStatusCode.Created);
        var sender = Create(handler, key, value);
        Assert.False(sender.IsConfigured);
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            sender.SendConfirmationAsync("user@example.test", "https://radar.test/confirm", default));
        Assert.Null(handler.Url);
    }

    [Fact]
    public async Task CancellationIsPreserved()
    {
        var sender = Create(new RecordingHandler(HttpStatusCode.Created));
        using var cancellation = new CancellationTokenSource();
        cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            sender.SendConfirmationAsync("user@example.test", "https://radar.test/confirm", cancellation.Token));
    }

    private static SmtpChangeEmailSender Create(RecordingHandler handler, string? key = null, string? value = null)
    {
        var values = new Dictionary<string, string?>
        {
            ["Email:Mode"] = "Brevo", ["Email:BrevoApiKey"] = "test-api-key",
            ["Email:From"] = "alerts@example.test", ["Email:FromName"] = "Radar",
            ["Email:PublicBaseUrl"] = "https://radar.test"
        };
        if (key is not null) values[key] = value;
        return new(new ConfigurationBuilder().AddInMemoryCollection(values).Build(),
            Host.CreateApplicationBuilder(new HostApplicationBuilderSettings
                { EnvironmentName = Environments.Production }).Environment, new ClientFactory(handler));
    }

    private sealed class ClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class RecordingHandler(HttpStatusCode status) : HttpMessageHandler
    {
        public string? Url, Key, Body;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            ct.ThrowIfCancellationRequested();
            Url = request.RequestUri!.ToString();
            Key = request.Headers.GetValues("api-key").Single();
            Body = await request.Content!.ReadAsStringAsync(ct);
            return new(status) { Content = new StringContent("sensitive-provider-response") };
        }
    }
}
