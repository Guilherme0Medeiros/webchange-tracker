using System.Net;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using WebChangeRadar.Api.Configuration;
using Xunit;

namespace WebChangeRadar.UnitTests;

public class ClientAddressTests
{
    [Theory]
    [InlineData("shared-secret", "203.0.113.10", "::ffff:203.0.113.10")]
    [InlineData("wrong-secret", "203.0.113.10", "::ffff:192.0.2.5")]
    [InlineData("", "203.0.113.10", "::ffff:192.0.2.5")]
    [InlineData("shared-secret", "203.0.113.10, 192.0.2.1", "::ffff:192.0.2.5")]
    public void OnlyAuthenticatedProxyCanSelectClientAddress(string token, string address, string expected)
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["FrontendProxy:Token"] = "shared-secret"
        }).Build();
        using var services = new ServiceCollection().AddSingleton<IConfiguration>(config).BuildServiceProvider();
        var context = new DefaultHttpContext { RequestServices = services };
        context.Connection.RemoteIpAddress = IPAddress.Parse("192.0.2.5");
        context.Request.Headers["X-Radar-Proxy-Token"] = token;
        context.Request.Headers["X-Radar-Client-IP"] = address;
        Assert.Equal(expected, ClientAddress.Resolve(context));
    }
}
