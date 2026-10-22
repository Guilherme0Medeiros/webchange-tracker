using Microsoft.EntityFrameworkCore;
using WebChangeRadar.Api.Data;

namespace WebChangeRadar.Api.Configuration;

// Read-only checks shared by local preflight and HTTP readiness. /health stays a liveness probe.
public static class DevelopmentReadiness
{
    public static async Task<bool> CheckDatabaseAsync(ApplicationDbContext database, CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(5));
        try
        {
            return await database.Database.CanConnectAsync(timeout.Token) &&
                !(await database.Database.GetPendingMigrationsAsync(timeout.Token)).Any();
        }
        catch (Exception exception) when (exception is not OutOfMemoryException)
        {
            // Connection exceptions can include credentials. Return only a safe diagnostic.
            return false;
        }
    }

    public static async Task<IResult> RespondAsync(ApplicationDbContext database, IConfiguration configuration, CancellationToken cancellationToken)
    {
        var ready = await CheckDatabaseAsync(database, cancellationToken);
        return Results.Json(new
        {
            service = "WebChangeRadar.Api",
            status = ready ? "ready" : "unavailable",
            // A random, non-secret launch identifier prevents accepting a different local API.
            session = configuration["WEBCHANGE_DEV_SESSION"]
        }, statusCode: ready ? StatusCodes.Status200OK : StatusCodes.Status503ServiceUnavailable);
    }
}
