using System.Management;
using HackHunter.Client.Models;
using HackHunter.Client.Services;

namespace HackHunter.Client.Scanners;

public class ServicesScanner : IScanner
{
    public string Key => "services";
    public string Label => "Services Analysis";

    public Task<ModuleResult> ScanAsync(CancellationToken ct, IProgress<string>? progress = null)
    {
        var result = new ModuleResult { ModuleKey = Key };
        progress?.Report("Enumerating Windows services...");

        var items = new List<Dictionary<string, object?>>();
        try
        {
            using var searcher = new ManagementObjectSearcher("SELECT Name,DisplayName,State,StartMode,PathName,Description,StartName FROM Win32_Service");
            foreach (ManagementObject svc in searcher.Get())
            {
                ct.ThrowIfCancellationRequested();
                var name = svc["Name"]?.ToString();
                var display = svc["DisplayName"]?.ToString();
                var state = svc["State"]?.ToString();
                var startMode = svc["StartMode"]?.ToString();
                var pathName = svc["PathName"]?.ToString();
                var description = svc["Description"]?.ToString();
                var startName = svc["StartName"]?.ToString();
                var filePath = ExtractPath(pathName);
                var sig = SignatureUtil.Check(filePath);

                var entry = new Dictionary<string, object?>
                {
                    ["name"] = name,
                    ["displayName"] = display,
                    ["state"] = state,
                    ["startMode"] = startMode,
                    ["pathName"] = pathName,
                    ["filePath"] = filePath,
                    ["runAs"] = startName,
                    ["signed"] = sig.IsSigned,
                    ["signatureValid"] = sig.IsValid,
                    ["signer"] = sig.Subject,
                    ["description"] = Truncate(description, 300)
                };
                items.Add(entry);

                bool nameSuspicious = ScanContext.LooksSuspiciousName(name) || ScanContext.LooksSuspiciousName(display) || ScanContext.LooksSuspiciousName(pathName);
                bool inTemp = ScanContext.IsInTempOrUserWritable(filePath);
                bool unsigned_ = !sig.IsSigned && !string.IsNullOrWhiteSpace(filePath);

                if (nameSuspicious)
                {
                    result.Findings.Add(new FindingDto
                    {
                        Severity = inTemp ? "high" : "medium",
                        Code = "SVC_SUSPICIOUS_NAME",
                        Title = $"Service with suspicious name/path: {display ?? name}",
                        Description = "A Windows service name or binary path contains a keyword associated with game manipulation tooling. Manual review required.",
                        Evidence = entry
                    });
                }
                else if (unsigned_ && inTemp)
                {
                    result.Findings.Add(new FindingDto
                    {
                        Severity = "low",
                        Code = "SVC_UNSIGNED_TEMP",
                        Title = $"Unsigned service binary in user-writable location: {display ?? name}",
                        Description = "Service points to an unsigned binary in a user-writable location. This is uncommon for legitimate services and warrants review.",
                        Evidence = entry
                    });
                }
            }
        }
        catch (Exception ex)
        {
            result.Summary["error"] = ex.Message;
            result.Findings.Add(new FindingDto
            {
                Severity = "informational",
                Code = "SVC_ENUM_ERROR",
                Title = "Service enumeration partially failed",
                Description = $"Could not fully enumerate services: {ex.Message}",
                Evidence = new Dictionary<string, object?> { ["error"] = ex.Message }
            });
        }

        result.Summary["serviceCount"] = items.Count;
        result.Summary["runningCount"] = items.Count(i => string.Equals(i.GetValueOrDefault("state")?.ToString(), "Running", StringComparison.OrdinalIgnoreCase));
        result.Summary["unsignedCount"] = items.Count(i => i.GetValueOrDefault("signed") is false && i.GetValueOrDefault("filePath") != null);

        result.Findings.Insert(0, new FindingDto
        {
            Severity = "informational",
            Code = "SVC_INVENTORY",
            Title = "Windows services inventory collected",
            Description = $"Collected metadata for {items.Count} services.",
            Evidence = new Dictionary<string, object?> { ["services"] = items.OrderBy(x => x["displayName"]?.ToString()).ToList() }
        });

        return Task.FromResult(result);
    }

    private static string? ExtractPath(string? command)
    {
        if (string.IsNullOrWhiteSpace(command)) return null;
        var s = command.Trim();
        if (s.StartsWith('"'))
        {
            var end = s.IndexOf('"', 1);
            if (end > 1) return s.Substring(1, end - 1);
        }
        var lower = s.ToLowerInvariant();
        var idx = lower.IndexOf(".exe");
        if (idx >= 0) return s.Substring(0, idx + 4).Trim();
        if (idx < 0)
        {
            idx = lower.IndexOf(".sys");
            if (idx >= 0) return s.Substring(0, idx + 4).Trim();
        }
        return s.Split(' ')[0];
    }

    private static string? Truncate(string? s, int max) =>
        string.IsNullOrEmpty(s) ? s : (s.Length <= max ? s : s.Substring(0, max) + "...");
}
