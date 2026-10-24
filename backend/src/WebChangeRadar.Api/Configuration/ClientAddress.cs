using System.Net;
using System.Security.Cryptography;
using System.Text;

namespace WebChangeRadar.Api.Configuration;

public static class ClientAddress
{
    public static string Resolve(HttpContext context)
    {
        var configuration = context.RequestServices.GetRequiredService<IConfiguration>();
        var expected = configuration["FrontendProxy:Token"];
        var supplied = context.Request.Headers["X-Radar-Proxy-Token"].ToString();
        if (!string.IsNullOrWhiteSpace(expected) && supplied.Length <= 512 &&
            CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(supplied)) &&
            IPAddress.TryParse(context.Request.Headers["X-Radar-Client-IP"].ToString(), out var clientIp))
            return clientIp.MapToIPv6().ToString();
        return context.Connection.RemoteIpAddress?.MapToIPv6().ToString() ?? "unknown";
    }
}
