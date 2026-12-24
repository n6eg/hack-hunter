using HackHunter.Client.Models;

namespace HackHunter.Client.Scanners;

public interface IScanner
{
    string Key { get; }
    string Label { get; }
    Task<ModuleResult> ScanAsync(CancellationToken ct, IProgress<string>? progress = null);
}

public static class ScanContext
{
    // Default FiveM locations (user-level, no admin required)
    public static string LocalAppData => Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    public static string RoamingAppData => Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
    public static string UserProfile => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

    public static string[] FiveMCandidatePaths => new[]
    {
        Path.Combine(LocalAppData, "FiveM", "FiveM.app"),
        Path.Combine(LocalAppData, "FiveM"),
        Path.Combine(LocalAppData, "FiveM", "FiveM.app", "data"),
        Path.Combine(LocalAppData, "FiveM", "FiveM.app", "citizen"),
    };

    public static string? ResolveFiveMApp()
    {
        var p = Path.Combine(LocalAppData, "FiveM", "FiveM.app");
        return Directory.Exists(p) ? p : null;
    }

    // Known suspicious filename patterns (conservative indicators, NOT proof of cheating)
    // These are generic indicators that warrant review. They are not a definitive cheat list.
    public static readonly string[] SuspiciousNamePatterns = new[]
    {
        "inject", "injector", "loader", "bypass", "spoof", "spooffer",
        "aimbot", "triggerbot", "wallhack", "esp", "radarhack",
        "lua_executor", "executor", "modmenu", "cheat", "trainer"
    };

    // Trusted publisher substrings (for context, not a whitelist for safety decisions)
    public static readonly string[] TrustedPublishers = new[]
    {
        "Microsoft", "Google", "NVIDIA", "AMD", "Intel", "Valve", "Discord",
        "Epic Games", "Rockstar", "Electronic Arts", "Adobe", "Mozilla",
        "Realtek", "Logitech", "Citrix", "CrowdStrike", "SentinelOne"
    };

    public static bool LooksSuspiciousName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return false;
        var lower = name.ToLowerInvariant();
        return SuspiciousNamePatterns.Any(p => lower.Contains(p));
    }

    public static bool IsInTempOrUserWritable(string? path)
    {
        if (string.IsNullOrWhiteSpace(path)) return false;
        var lower = path.ToLowerInvariant();
        var temp = Path.GetTempPath().ToLowerInvariant();
        var downloads = Path.Combine(UserProfile, "Downloads").ToLowerInvariant();
        var desktop = Environment.GetFolderPath(Environment.SpecialFolder.Desktop).ToLowerInvariant();
        var appDataLocalTemp = Path.Combine(LocalAppData, "Temp").ToLowerInvariant();
        return lower.StartsWith(temp) || lower.StartsWith(downloads) || lower.StartsWith(desktop) || lower.StartsWith(appDataLocalTemp);
    }
}
