using System.Diagnostics;
using System.IO;
using Microsoft.Win32;
using HackHunter.Client.Models;
using HackHunter.Client.Services;

namespace HackHunter.Client.Scanners;

public class RecentActivityScanner : IScanner
{
    public string Key => "recent_activity";
    public string Label => "Recent Activity";

    public Task<ModuleResult> ScanAsync(CancellationToken ct, IProgress<string>? progress = null)
    {
        var result = new ModuleResult { ModuleKey = Key };
        progress?.Report("Collecting recent activity metadata...");

        var items = new List<Dictionary<string, object?>>();

        // 1) Recent folder shortcuts metadata (no file contents)
        try
        {
            var recentDir = Environment.GetFolderPath(Environment.SpecialFolder.Recent);
            if (Directory.Exists(recentDir))
            {
                var recentFiles = new DirectoryInfo(recentDir)
                    .GetFiles()
                    .OrderByDescending(f => f.LastWriteTimeUtc)
                    .Take(40);
                foreach (var f in recentFiles)
                {
                    ct.ThrowIfCancellationRequested();
                    items.Add(new Dictionary<string, object?>
                    {
                        ["source"] = "RecentFolder",
                        ["name"] = f.Name,
                        ["path"] = f.FullName,
                        ["lastWriteUtc"] = f.LastWriteTimeUtc.ToString("o")
                    });
                }
            }
        }
        catch { }

        // 2) UserAssist (executed GUI programs) - metadata only
        // Registry stores ROT13 encoded names. We decode and only keep the executable name/path metadata.
        try
        {
            CollectUserAssist(items, ct);
        }
        catch { }

        // 3) Prefetch is admin-protected on many systems; try read-only listing
        try
        {
            var prefetch = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Prefetch");
            if (Directory.Exists(prefetch))
            {
                var pfFiles = new DirectoryInfo(prefetch)
                    .GetFiles("*.pf")
                    .OrderByDescending(f => f.LastWriteTimeUtc)
                    .Take(60);
                foreach (var f in pfFiles)
                {
                    ct.ThrowIfCancellationRequested();
                    items.Add(new Dictionary<string, object?>
                    {
                        ["source"] = "Prefetch",
                        ["name"] = f.Name,
                        ["path"] = f.FullName,
                        ["lastWriteUtc"] = f.LastWriteTimeUtc.ToString("o"),
                        ["sizeBytes"] = f.Length
                    });
                }
                result.Summary["prefetchAvailable"] = true;
            }
            else
            {
                result.Summary["prefetchAvailable"] = false;
            }
        }
        catch
        {
            result.Summary["prefetchAvailable"] = false;
        }

        // Flag suspicious names in recent activity (low/medium depending on context)
        foreach (var item in items)
        {
            var name = item.GetValueOrDefault("name")?.ToString();
            if (ScanContext.LooksSuspiciousName(name))
            {
                result.Findings.Add(new FindingDto
                {
                    Severity = "medium",
                    Code = "ACTIVITY_SUSPICIOUS_NAME",
                    Title = $"Recent activity entry with suspicious name: {name}",
                    Description = "A recent activity record references a name containing a keyword associated with manipulation tooling. This is a contextual indicator only; confirm what the file is.",
                    Evidence = item
                });
            }
        }

        result.Summary["itemCount"] = items.Count;
        result.Summary["note"] = "Recent activity collection is metadata-only (names/timestamps). No document contents, browser history, or personal files were read.";

        result.Findings.Insert(0, new FindingDto
        {
            Severity = "informational",
            Code = "ACTIVITY_INVENTORY",
            Title = "Recent activity metadata collected",
            Description = $"Collected {items.Count} recent activity metadata entries (Recent folder / UserAssist / Prefetch where accessible).",
            Evidence = new Dictionary<string, object?> { ["items"] = items.Take(200).ToList() }
        });

        return Task.FromResult(result);
    }

    private static void CollectUserAssist(List<Dictionary<string, object?>> items, CancellationToken ct)
    {
        // UserAssist locations
        string basePath = @"Software\Microsoft\Windows\CurrentVersion\Explorer\UserAssist";
        using var baseKey = Registry.CurrentUser.OpenSubKey(basePath);
        if (baseKey == null) return;

        foreach (var guid in baseKey.GetSubKeyNames())
        {
            ct.ThrowIfCancellationRequested();
            using var countKey = baseKey.OpenSubKey(guid + @"\Count");
            if (countKey == null) continue;
            foreach (var valueName in countKey.GetValueNames())
            {
                ct.ThrowIfCancellationRequested();
                var decoded = Rot13(valueName);
                // Keep only executable-ish entries to limit noise
                if (!decoded.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) &&
                    !decoded.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase)) continue;
                items.Add(new Dictionary<string, object?>
                {
                    ["source"] = "UserAssist",
                    ["name"] = Path.GetFileName(decoded),
                    ["path"] = decoded
                });
            }
        }
    }

    private static string Rot13(string input)
    {
        char[] chars = input.ToCharArray();
        for (int i = 0; i < chars.Length; i++)
        {
            char c = chars[i];
            if (c >= 'a' && c <= 'z') chars[i] = (char)('a' + (c - 'a' + 13) % 26);
            else if (c >= 'A' && c <= 'Z') chars[i] = (char)('A' + (c - 'A' + 13) % 26);
        }
        return new string(chars);
    }
}
