using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using WebChangeRadar.Api.Data;
using WebChangeRadar.Api.Services.Comparison;
using WebChangeRadar.Api.Services.Extraction;

namespace WebChangeRadar.Api.Features.Demo;

public sealed class DemoSessions(ApplicationDbContext db, UserManager<ApplicationUser> users,
    IContentExtractor extractor, TimeProvider clock)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(2);

    public async Task<ApplicationUser?> CreateAsync(CancellationToken ct)
    {
        await CleanupAsync(ct);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        // Bound anonymous resource creation, including simultaneous requests on different instances.
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(72418001)", ct);
        if (await db.Users.CountAsync(x => x.DemoExpiresAt != null, ct) >= 100) return null;

        var now = clock.GetUtcNow().UtcDateTime;
        var user = new ApplicationUser
        {
            UserName = $"visitante-{Guid.NewGuid():N}",
            DemoExpiresAt = now.Add(Lifetime)
        };
        // Identity requires a unique email. This reserved, non-deliverable address is never used for sending.
        user.Email = $"{user.UserName}@demo.invalid";
        var result = await users.CreateAsync(user);
        if (!result.Succeeded) throw new InvalidOperationException(
            "Could not create demo session: " + string.Join(", ", result.Errors.Select(x => x.Code)));

        var monitor = new Data.Monitor
        {
            Id = Guid.NewGuid(), UserId = user.Id, Name = "Concurso público · prazo de inscrição (exemplo)",
            Url = "", IntervalMinutes = 60, ContentSelector = "main", DemoRevision = 1,
            CreatedAt = now.AddMinutes(-15), UpdatedAt = now, NextCheckAt = now.AddHours(1)
        };
        monitor.Url = DemoScenario.PageUrl(monitor.Id);
        var before = Snapshot(monitor.Id, 0, now.AddMinutes(-15));
        var after = Snapshot(monitor.Id, 1, now.AddMinutes(-5));
        monitor.CurrentSnapshotId = after.Id;
        var change = new ChangeEvent { Id = Guid.NewGuid(), MonitorId = monitor.Id,
            OldSnapshotId = before.Id, NewSnapshotId = after.Id, DetectedAt = after.CapturedAt };
        db.Monitors.Add(monitor);
        db.Snapshots.AddRange(before, after);
        db.ChangeEvents.Add(change);
        db.Notifications.Add(new Notification { Id = Guid.NewGuid(), UserId = user.Id,
            ChangeEventId = change.Id, CreatedAt = change.DetectedAt });
        foreach (var capturedAt in new[] { before.CapturedAt, after.CapturedAt })
            db.CheckRuns.Add(new CheckRun { Id = Guid.NewGuid(), MonitorId = monitor.Id,
                TriggerType = "demo", Status = "success", RequestedAt = capturedAt,
                StartedAt = capturedAt, FinishedAt = capturedAt.AddMilliseconds(120), HttpStatusCode = 200 });

        var paused = new Data.Monitor { Id = Guid.NewGuid(), UserId = user.Id,
            Name = "Concurso público · exemplo pausado", Url = "", IntervalMinutes = 360,
            ContentSelector = "main", DemoRevision = 0, Status = "paused",
            CreatedAt = now.AddMinutes(-10), UpdatedAt = now };
        paused.Url = DemoScenario.PageUrl(paused.Id);
        db.Monitors.Add(paused);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return user;
    }

    private Snapshot Snapshot(Guid monitorId, int revision, DateTime at)
    {
        var text = extractor.ExtractSelected(DemoScenario.Html(revision), "main")!;
        return new Snapshot { Id = Guid.NewGuid(), MonitorId = monitorId,
            NormalizedText = text, ContentHash = ChangeDetector.Detect(text, null).ContentHash,
            CapturedAt = at };
    }

    public async Task<int> CleanupAsync(CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var now = clock.GetUtcNow().UtcDateTime;
        var expired = await db.Users.FromSqlInterpolated($"""
            SELECT * FROM "AspNetUsers" WHERE "DemoExpiresAt" <= {now}
            ORDER BY "DemoExpiresAt" LIMIT 100 FOR UPDATE SKIP LOCKED
            """).AsNoTracking().Select(x => x.Id).ToListAsync(ct);
        if (expired.Count == 0) return 0;
        // Events reference two snapshots with RESTRICT. Remove events before cascading user deletion.
        await db.ChangeEvents.Where(x => expired.Contains(x.Monitor.UserId)).ExecuteDeleteAsync(ct);
        var deleted = await db.Users.Where(x => expired.Contains(x.Id)).ExecuteDeleteAsync(ct);
        await transaction.CommitAsync(ct);
        return deleted;
    }
}

public sealed class DemoCleanupWorker(IServiceScopeFactory scopes, ILogger<DemoCleanupWorker> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(15));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<DemoSessions>().CleanupAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex) { logger.LogError(ex, "Demo session cleanup failed."); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
