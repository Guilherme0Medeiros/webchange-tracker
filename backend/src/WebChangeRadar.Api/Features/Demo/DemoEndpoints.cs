using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using WebChangeRadar.Api.Data;
using WebChangeRadar.Api.Features.Auth;
using WebChangeRadar.Api.Features.Checks;

namespace WebChangeRadar.Api.Features.Demo;

public static class DemoEndpoints
{
    public static void MapDemoEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/auth/demo", StartAsync).RequireRateLimiting("demo-start")
            .AddEndpointFilter<RequireCsrfTokenFilter>();
        app.MapGet("/api/demo/pages/{id:guid}", PageAsync).RequireAuthorization();
        app.MapPost("/api/demo/monitors/{id:guid}/advance", AdvanceAsync).RequireAuthorization()
            .AddEndpointFilter<RequireCsrfTokenFilter>();
    }

    private static async Task<IResult> StartAsync(HttpContext http, DemoSessions sessions,
        UserManager<ApplicationUser> users, SignInManager<ApplicationUser> signInManager,
        TimeProvider clock, CancellationToken ct)
    {
        if (http.User.Identity?.IsAuthenticated == true)
        {
            var current = await users.GetUserAsync(http.User);
            if (current is not null && (!current.IsDemo || current.DemoExpiresAt > clock.GetUtcNow().UtcDateTime))
                return Results.Ok(new AuthEndpoints.UserResponse(current.Id, current.Email ?? "",
                    current.IsDemo, current.DemoExpiresAt));
        }
        var user = await sessions.CreateAsync(ct);
        if (user is null) return Results.Problem(statusCode: 503,
            title: "A demonstração está com muitos visitantes. Tente novamente em alguns minutos.");
        await signInManager.SignInWithClaimsAsync(user, new AuthenticationProperties
        {
            IsPersistent = false, AllowRefresh = false,
            ExpiresUtc = new DateTimeOffset(user.DemoExpiresAt!.Value, TimeSpan.Zero)
        }, [new Claim("demo", "true")]);
        return Results.Ok(new AuthEndpoints.UserResponse(user.Id, "", true, user.DemoExpiresAt));
    }

    private static async Task<IResult> PageAsync(HttpContext http, ApplicationDbContext db, Guid id,
        CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        var userId = http.User.FindFirstValue(ClaimTypes.NameIdentifier)!;
        var revision = await db.Monitors.Where(x => x.Id == id && x.UserId == userId &&
            x.User.DemoExpiresAt != null).Select(x => x.DemoRevision).SingleOrDefaultAsync(ct);
        return revision is null ? Results.NotFound() : Results.Content(DemoScenario.Html(revision.Value), "text/html; charset=utf-8");
    }

    private static async Task<IResult> AdvanceAsync(HttpContext http, ApplicationDbContext db,
        CheckProcessor processor, Guid id, TimeProvider clock, CancellationToken ct)
    {
        var userId = http.User.FindFirstValue(ClaimTypes.NameIdentifier)!;
        var now = clock.GetUtcNow().UtcDateTime;
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            var monitor = await db.Monitors.FromSqlInterpolated(
                $"SELECT * FROM \"Monitors\" WHERE \"Id\" = {id} AND \"UserId\" = {userId} FOR UPDATE")
                .SingleOrDefaultAsync(ct);
            if (monitor?.DemoRevision is null || !await db.Users.AnyAsync(x => x.Id == userId &&
                    x.DemoExpiresAt > now, ct)) return Results.NotFound();
            if (monitor.Status != "active") return Results.Problem(statusCode: 409,
                title: "Reative o exemplo antes de testar uma mudança.");
            if (monitor.DemoRevision >= DemoScenario.MaxChanges) return Results.Problem(statusCode: 429,
                title: "Você concluiu os testes deste exemplo. Explore o histórico ou crie seu próprio monitor.");
            if (await db.CheckRuns.AnyAsync(x => x.MonitorId == id &&
                    (x.Status == "pending" || x.Status == "running" || x.RequestedAt > now.AddSeconds(-10)), ct))
                return Results.Problem(statusCode: 429, title: "Aguarde alguns segundos antes do próximo teste.");
            monitor.DemoRevision++;
            db.CheckRuns.Add(new CheckRun { Id = Guid.NewGuid(), MonitorId = id, TriggerType = "demo", RequestedAt = now });
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        await processor.ProcessMonitorAsync(id, ct);
        var changeId = await db.ChangeEvents.AsNoTracking().Where(x => x.MonitorId == id)
            .OrderByDescending(x => x.DetectedAt).Select(x => (Guid?)x.Id).FirstOrDefaultAsync(ct);
        return Results.Ok(new { changeId });
    }
}
