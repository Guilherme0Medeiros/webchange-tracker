using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using WebChangeRadar.Api.Data;
using WebChangeRadar.Api.Features.Auth;
using WebChangeRadar.Api.Features.Notifications;
using WebChangeRadar.Api.Configuration;
using WebChangeRadar.Api.Features.Demo;

namespace WebChangeRadar.Api.Features.Checks;

public static class CheckProcessingEndpoints
{
    public static void MapCheckProcessingEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/monitors/{id:guid}/checks", RunManualAsync)
            .RequireAuthorization().AddEndpointFilter<RequireCsrfTokenFilter>();
        app.MapPost("/internal/jobs/process-due", ProcessAsync);
        if (app.ServiceProvider.GetRequiredService<IHostEnvironment>().IsDevelopment())
        {
            // Authenticate the scheduler without processing monitors or sending email.
            app.MapGet("/internal/jobs/health", (HttpContext http, IConfiguration configuration,
                ApplicationDbContext database, CancellationToken ct) =>
                IsAuthorized(http, configuration)
                    ? DevelopmentReadiness.RespondAsync(database, configuration, ct)
                    : Task.FromResult<IResult>(Results.Unauthorized()));
        }
    }

    private static async Task<IResult> RunManualAsync(HttpContext http, ApplicationDbContext db, Guid id,
        TimeProvider clock, CheckProcessor processor, EmailOutboxProcessor emails, CancellationToken ct)
    {
        var userId = http.User.FindFirstValue(ClaimTypes.NameIdentifier)!;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var monitor = await db.Monitors.FromSqlInterpolated(
            $"SELECT * FROM \"Monitors\" WHERE \"Id\" = {id} AND \"UserId\" = {userId} FOR UPDATE")
            .SingleOrDefaultAsync(ct);
        if (monitor is null) return Results.Problem(statusCode: 404, title: "Monitoramento não encontrado.");
        if (monitor.Status != "active") return Results.Problem(statusCode: 409, title: "O monitoramento está pausado.");
        var now = clock.GetUtcNow().UtcDateTime;
        var recent = await db.CheckRuns.Where(x => x.MonitorId == id && x.TriggerType == "manual" &&
                x.RequestedAt > now.AddMinutes(-5)).OrderByDescending(x => x.RequestedAt)
            .Select(x => x.RequestedAt).Take(2).ToListAsync(ct);
        if (recent.Count >= 2)
        {
            http.Response.Headers.RetryAfter = Math.Max(1,
                (int)Math.Ceiling((recent[^1].AddMinutes(5) - now).TotalSeconds))
                .ToString(System.Globalization.CultureInfo.InvariantCulture);
            return Results.Problem(statusCode: 429,
                title: "Você pode verificar cada página duas vezes a cada cinco minutos. Aguarde antes de tentar novamente.");
        }
        if (await db.CheckRuns.AnyAsync(x => x.MonitorId == id && x.Status == "running" && x.LeaseExpiresAt > now, ct))
            return Results.Problem(statusCode: 409, title: "Esta página já está sendo verificada. Aguarde o resultado.");
        var run = new CheckRun { Id = Guid.NewGuid(), MonitorId = id, TriggerType = "manual", RequestedAt = now };
        db.CheckRuns.Add(run);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        await processor.ProcessRunAsync(run.Id, ct);
        var completed = await db.CheckRuns.AsNoTracking().Where(x => x.Id == run.Id)
            .Select(x => new { x.Id, x.Status, x.FinishedAt }).SingleAsync(ct);
        if (completed.Status == "success")
        {
            var changeId = await db.ChangeEvents.Where(x => x.MonitorId == id && x.DetectedAt == completed.FinishedAt)
                .Select(x => (Guid?)x.Id).FirstOrDefaultAsync(ct);
            if (changeId is Guid change) await emails.ProcessChangeAsync(change, ct);
        }
        return Results.Accepted($"/api/monitors/{id}/checks", new { completed.Id, completed.Status });
    }

    private static async Task<IResult> ProcessAsync(HttpContext http, IConfiguration configuration,
        CheckProcessor processor, EmailOutboxProcessor emailProcessor, DemoSessions demos, CancellationToken ct)
    {
        if (!IsAuthorized(http, configuration)) return Results.Unauthorized();
        var processed = await processor.ProcessAsync(ct);
        var emailsProcessed = await emailProcessor.ProcessAsync(ct);
        var demosRemoved = await demos.CleanupAsync(ct);
        return Results.Ok(new { processed, emailsProcessed, demosRemoved });
    }

    private static bool IsAuthorized(HttpContext http, IConfiguration configuration)
    {
        var configured = configuration["InternalJobs:Token"];
        var supplied = http.Request.Headers.Authorization.ToString();
        return !string.IsNullOrWhiteSpace(configured) && supplied.StartsWith("Bearer ", StringComparison.Ordinal) &&
            CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(configured), Encoding.UTF8.GetBytes(supplied[7..]));
    }
}
