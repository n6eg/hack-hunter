using System.Diagnostics;
using System.IO;
using HackHunter.Client.Models;
using HackHunter.Client.Services;

namespace HackHunter.Client.Scanners;

public class ProcessScanner : IScanner
{
    public string Key => "processes";
    public string Label => "Process Analysis";

    public Task<ModuleResult> ScanAsync(CancellationToken ct, IProgress<string>? progress = null)
    {
        var result = new ModuleResult { ModuleKey = Key };
        progress?.Report("Enumerating active processes...");

        var processes = Process.GetProcesses();
        var items = new List<Dictionary<string, object?>>();
        int signed = 0, unsignedCount = 0, suspiciousName = 0, tempLocation = 0;

        foreach (var p in processes)
        {
            ct.ThrowIfCancellationRequested();
            string? path = null;
            string? company = null;
            string? fileVersion = null;
            DateTime? startTime = null;
            try { path = p.MainModule?.FileName; } catch { /* access denied for some system processes */ }
            try { startTime = p.StartTime; } catch { }
            try
            {
                if (!string.IsNullOrWhiteSpace(path))
                {
                    var vi = FileVersionInfo.GetVersionInfo(path);
                    company = vi.CompanyName;
                    fileVersion = vi.FileVersion;
                }
            }
            catch { }

            var sig = SignatureUtil.Check(path);
            if (sig.IsSigned) signed++; else if (!string.IsNullOrWhiteSpace(path)) unsignedCount++;

            bool nameSuspicious = ScanContext.LooksSuspiciousName(p.ProcessName) || ScanContext.LooksSuspiciousName(path);
            bool inTemp = ScanContext.IsInTempOrUserWritable(path);
            if (nameSuspicious) suspiciousName++;
            if (inTemp) tempLocation++;

            var item = new Dictionary<string, object?>
            {
                ["pid"] = p.Id,
                ["name"] = p.ProcessName,
                ["path"] = path,
                ["company"] = company,
                ["fileVersion"] = fileVersion,
                ["startTime"] = startTime?.ToString("o"),
                ["signed"] = sig.IsSigned,
                ["signatureValid"] = sig.IsValid,
                ["signer"] = sig.Subject,
                ["issuer"] = sig.Issuer
            };
            items.Add(item);

            // Findings (conservative): only flag when multiple signals combine or name is clearly suspicious
            if (nameSuspicious)
            {
                result.Findings.Add(new FindingDto
                {
                    Severity = inTemp ? "high" : "medium",
                    Code = "PROC_SUSPICIOUS_NAME",
                    Title = $"Process with suspicious name: {p.ProcessName}",
                    Description = "A running process name/path contains a keyword commonly associated with injection or game manipulation tooling. Name-based indicators can be false positives; verify the file path, signature, and origin.",
                    Evidence = item
                });
            }
            else if (!sig.IsSigned && inTemp && !string.IsNullOrWhiteSpace(path))
            {
                // Unsigned + running from temp/downloads is noteworthy but common for some installers; keep low.
                result.Findings.Add(new FindingDto
                {
                    Severity = "low",
                    Code = "PROC_UNSIGNED_TEMP",
                    Title = $"Unsigned process running from user-writable location: {p.ProcessName}",
                    Description = "Process is unsigned and executing from a user-writable location (Temp/Downloads/Desktop). This can be benign (installers, portable apps) but is also a common pattern for untrusted tools.",
                    Evidence = item
                });
            }
        }

        result.Summary["processCount"] = items.Count;
        result.Summary["signedCount"] = signed;
        result.Summary["unsignedOrUnknownCount"] = unsignedCount;
        result.Summary["suspiciousNameMatches"] = suspiciousName;
        result.Summary["userWritableLocationCount"] = tempLocation;
        result.Summary["note"] = "Process metadata was collected from user-accessible process information. Some system processes may not expose full path metadata without elevated privileges.";

        // Include a compact process list as informational evidence (capped)
        result.Findings.Insert(0, new FindingDto
        {
            Severity = "informational",
            Code = "PROC_INVENTORY",
            Title = "Active process inventory collected",
            Description = $"Collected metadata for {items.Count} running processes (path/signature where accessible).",
            Evidence = new Dictionary<string, object?> { ["processes"] = items.OrderBy(x => x["name"]?.ToString()).Take(300).ToList() }
        });

        return Task.FromResult(result);
    }
}
