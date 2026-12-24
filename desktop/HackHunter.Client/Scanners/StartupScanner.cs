using Microsoft.Win32;
using HackHunter.Client.Models;
using HackHunter.Client.Services;

namespace HackHunter.Client.Scanners;

public class StartupScanner : IScanner
{
    public string Key => "startup";
    public string Label => "Startup Analysis";

    public Task<ModuleResult> ScanAsync(CancellationToken ct, IProgress<string>? progress = null)
    {
        var result = new ModuleResult { ModuleKey = Key };
        progress?.Report("Checking startup registry entries and startup folders...");

        var entries = new List<Dictionary<string, object?>>();

        // Registry Run keys
        var regLocations = new (RegistryKey hive, string path, string label)[]
        {
            (Registry.CurrentUser, @"Software\Microsoft\Windows\CurrentVersion\Run", "HKCU Run"),
            (Registry.CurrentUser, @"Software\Microsoft\Windows\CurrentVersion\RunOnce", "HKCU RunOnce"),
            (Registry.LocalMachine, @"Software\Microsoft\Windows\CurrentVersion\Run", "HKLM Run"),
            (Registry.LocalMachine, @"Software\Microsoft\Windows\CurrentVersion\RunOnce", "HKLM RunOnce"),
            (Registry.LocalMachine, @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run", "HKLM Run WOW6432"),
        };

        foreach (var (hive, path, label) in regLocations)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                using var key = hive.OpenSubKey(path);
                if (key == null) continue;
                foreach (var name in key.GetValueNames())
                {
                    try
                    {
                        var value = key.GetValue(name)?.ToString();
                        var filePath = ExtractPath(value);
                        var sig = SignatureUtil.Check(filePath);
                        var entry = new Dictionary<string, object?>
                        {
                            ["source"] = label,
                            ["name"] = name,
                            ["command"] = value,
                            ["filePath"] = filePath,
                            ["signed"] = sig.IsSigned,
                            ["signatureValid"] = sig.IsValid,
                            ["signer"] = sig.Subject
                        };
                        entries.Add(entry);
                        EmitFindingIfSuspicious(result, entry, name, filePath, value, label);
                    }
                    catch { }
                }
            }
            catch { }
        }

        // Startup folders
        var startupFolders = new[]
        {
            Environment.GetFolderPath(Environment.SpecialFolder.Startup),
            Environment.GetFolderPath(Environment.SpecialFolder.CommonStartup)
        };
        foreach (var folder in startupFolders)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                if (!Directory.Exists(folder)) continue;
                foreach (var file in Directory.GetFiles(folder))
                {
                    try
                    {
                        var fi = new FileInfo(file);
                        var sig = SignatureUtil.Check(file);
                        var entry = new Dictionary<string, object?>
                        {
                            ["source"] = "StartupFolder",
                            ["name"] = fi.Name,
                            ["command"] = file,
                            ["filePath"] = file,
                            ["signed"] = sig.IsSigned,
                            ["signatureValid"] = sig.IsValid,
                            ["signer"] = sig.Subject,
                            ["lastWrite"] = fi.LastWriteTimeUtc.ToString("o")
                        };
                        entries.Add(entry);
                        EmitFindingIfSuspicious(result, entry, fi.Name, file, file, "StartupFolder");
                    }
                    catch { }
                }
            }
            catch { }
        }

        result.Summary["entryCount"] = entries.Count;
        result.Summary["signedCount"] = entries.Count(e => e.GetValueOrDefault("signed") is true);
        result.Summary["unsignedCount"] = entries.Count(e => e.GetValueOrDefault("signed") is false && e.GetValueOrDefault("filePath") != null);

        result.Findings.Insert(0, new FindingDto
        {
            Severity = "informational",
            Code = "STARTUP_INVENTORY",
            Title = "Startup entries collected",
            Description = $"Collected {entries.Count} startup entries from registry Run keys and startup folders.",
            Evidence = new Dictionary<string, object?> { ["entries"] = entries }
        });

        return Task.FromResult(result);
    }

    private static void EmitFindingIfSuspicious(ModuleResult result, Dictionary<string, object?> entry, string name, string? filePath, string? command, string source)
    {
        bool nameSuspicious = ScanContext.LooksSuspiciousName(name) || ScanContext.LooksSuspiciousName(filePath) || ScanContext.LooksSuspiciousName(command);
        bool inTemp = ScanContext.IsInTempOrUserWritable(filePath);
        bool unsigned_ = entry.GetValueOrDefault("signed") is not true && !string.IsNullOrWhiteSpace(filePath);

        if (nameSuspicious)
        {
            result.Findings.Add(new FindingDto
            {
                Severity = inTemp ? "high" : "medium",
                Code = "STARTUP_SUSPICIOUS_NAME",
                Title = $"Startup entry with suspicious name: {name}",
                Description = $"A startup entry ({source}) references a name/path containing a keyword associated with game manipulation tooling. Manual review required.",
                Evidence = entry
            });
        }
        else if (unsigned_ && inTemp)
        {
            result.Findings.Add(new FindingDto
            {
                Severity = "low",
                Code = "STARTUP_UNSIGNED_TEMP",
                Title = $"Unsigned startup entry from user-writable location: {name}",
                Description = "Startup entry points to an unsigned file in a user-writable location. Can be benign but warrants review.",
                Evidence = entry
            });
        }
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
        // take up to .exe
        var lower = s.ToLowerInvariant();
        var idx = lower.IndexOf(".exe");
        if (idx >= 0) return s.Substring(0, idx + 4).Trim();
        return s.Split(' ')[0];
    }
}
