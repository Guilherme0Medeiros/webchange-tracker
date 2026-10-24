using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using WebChangeRadar.Api.Data;
using Xunit;

namespace WebChangeRadar.IntegrationTests;

public sealed class DataProtectionPersistenceTests(PostgreSqlFixture database) : IClassFixture<PostgreSqlFixture>
{
    private ServiceProvider CreateServices(string applicationName)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDbContext<ApplicationDbContext>(options => options.UseNpgsql(database.ConnectionString));
        services.AddDataProtection().SetApplicationName(applicationName)
            .PersistKeysToDbContext<ApplicationDbContext>();
        return services.BuildServiceProvider();
    }

    [Fact]
    public async Task NewInstanceReadsExistingKeysAndPreservesApplicationIsolation()
    {
        string protectedValue;
        using (var first = CreateServices("WebChangeRadar"))
        {
            protectedValue = first.GetRequiredService<IDataProtectionProvider>()
                .CreateProtector("restart-test").Protect("session-payload");
        }

        using (var restarted = CreateServices("WebChangeRadar"))
        {
            Assert.Equal("session-payload", restarted.GetRequiredService<IDataProtectionProvider>()
                .CreateProtector("restart-test").Unprotect(protectedValue));
        }

        using var otherApplication = CreateServices("OtherApplication");
        Assert.Throws<CryptographicException>(() => otherApplication.GetRequiredService<IDataProtectionProvider>()
            .CreateProtector("restart-test").Unprotect(protectedValue));

        await using var context = database.CreateContext();
        Assert.True(await context.DataProtectionKeys.AnyAsync());
    }
}
