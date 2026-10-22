using Microsoft.AspNetCore.Identity;

namespace WebChangeRadar.Api.Data;

public sealed class ApplicationUser : IdentityUser
{
    public DateTime? DemoExpiresAt { get; set; }
    public bool IsDemo => DemoExpiresAt is not null;
    public ICollection<Monitor> Monitors { get; } = new List<Monitor>();
}
