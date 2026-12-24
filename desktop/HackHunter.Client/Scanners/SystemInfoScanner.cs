using HackHunter.Client.Models;
using HackHunter.Client.Services;

namespace HackHunter.Client.Scanners;

public class SystemInfoScanner : IScanner
{
    public string Key => "system_info";
    public string Label => "System Information";

    public Task<ModuleResult> ScanAsync(CancellationToken ct, IProgress<string>? progress = null)
    {
        var result = new ModuleResult { ModuleKey = Key };
        progress?.Report("Collecting system and hardware information...");

        var device = SystemInfoCollector.Collect();
        result.Summary["hostname"] = device.Hostname;
        result.Summary["username"] = device.Username;
        result.Summary["osVersion"] = device.OsVersion;
        result.Summary["osBuild"] = device.OsBuild;
        result.Summary["architecture"] = device.Architecture;
        result.Summary["cpu"] = device.Cpu;
        result.Summary["ramGb"] = device.RamGb;
        result.Summary["gpu"] = device.Gpu;
        result.Summary["ipLocal"] = device.IpLocal;
        result.Summary["agentVersion"] = device.AgentVersion;

        progress?.Report("Collecting installed software inventory...");
        var software = SystemInfoCollector.GetInstalledSoftware();
        result.Summary["installedSoftwareCount"] = software.Count;

        // Only include a compact sample in summary; full list as a single informational finding evidence
        var top = software.Take(200).ToList();
        result.Summary["softwareSampleCount"] = top.Count;

        result.Findings.Add(new FindingDto
        {
            Severity = "informational",
            Code = "SYS_INVENTORY",
            Title = "System inventory collected",
            Description = $"Collected system metadata and an inventory of {software.Count} installed software entries (user-visible registry uninstall entries).",
            Evidence = new Dictionary<string, object?>
            {
                ["device"] = new Dictionary<string, object?>
                {
                    ["hostname"] = device.Hostname,
                    ["osVersion"] = device.OsVersion,
                    ["osBuild"] = device.OsBuild,
                    ["architecture"] = device.Architecture,
                    ["cpu"] = device.Cpu,
                    ["ramGb"] = device.RamGb,
                    ["gpu"] = device.Gpu
                },
                ["installedSoftware"] = top
            }
        });

        // Flag suspiciously named installed software (low severity, contextual only)
        var suspicious = software.Where(s => ScanContext.LooksSuspiciousName(s.GetValueOrDefault("name")?.ToString())).ToList();
        foreach (var s in suspicious.Take(20))
        {
            result.Findings.Add(new FindingDto
            {
                Severity = "low",
                Code = "SYS_SUSPICIOUS_SOFTWARE_NAME",
                Title = "Installed software with suspicious name keyword",
                Description = "An installed program name contains a keyword commonly associated with game manipulation tools. This is a name-based indicator only and may be a false positive; manual review is required.",
                Evidence = s
            });
        }
        if (suspicious.Count > 0) result.Summary["suspiciousSoftwareNameMatches"] = suspicious.Count;

        return Task.FromResult(result);
    }
}
