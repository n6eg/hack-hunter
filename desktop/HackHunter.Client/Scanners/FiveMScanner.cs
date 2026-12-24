using System.IO;
using System.Text.Json;
using HackHunter.Client.Models;
using HackHunter.Client.Services;

namespace HackHunter.Client.Scanners;

public class FiveMScanner : IScanner
{
    public string Key => "fivem_forensics";
    public string Label => "FiveM Forensics";

    public Task<ModuleResult> ScanAsync(CancellationToken ct, IProgress<string>? progress = null)
    {
        var result = new ModuleResult { ModuleKey = Key };
        progress?.Report("Locating FiveM installation...");

        var fivemRoot = Path.Combine(ScanContext.LocalAppData, "FiveM");
        var fivemApp = Path.Combine(fivemRoot, "FiveM.app");
        var dataDir = Path.Combine(fivemApp, "data");
        var logsDir = Path.Combine(fivemApp, "logs");
        var crashesDir = Path.Combine(fivemApp, "crashes");
        var pluginsDir = Path.Combine(fivemApp, "plugins");
        var citizenDir = Path.Combine(fivemApp, "citizen");

        bool exists = Directory.Exists(fivemRoot);
        result.Summary["fivemRoot"] = fivemRoot;
        result.Summary["fivemApp"] = fivemApp;
        result.Summary["installed"] = exists;

        if (!exists)
        {
            result.Summary["note"] = "FiveM directory was not found in the default LocalAppData location. Scan skipped for FiveM-specific checks.";
            result.Findings.Add(new FindingDto
            {
                Severity = "informational",
                Code = "FIVEM_NOT_FOUND",
                Title = "FiveM installation not found",
                Description = "No FiveM directory was found at the default location. This is not an indicator of wrongdoing; the user may not have FiveM installed or may use a non-standard location.",
                Evidence = new Dictionary<string, object?> { ["checkedPath"] = fivemRoot }
            });
            result.Status = "done";
            return Task.FromResult(result);
        }

        // Inventory key folders
        progress?.Report("Collecting FiveM directory metadata...");
        result.Summary["hasDataDir"] = Directory.Exists(dataDir);
        result.Summary["hasLogsDir"] = Directory.Exists(logsDir);
        result.Summary["hasCrashesDir"] = Directory.Exists(crashesDir);
        result.Summary["hasPluginsDir"] = Directory.Exists(pluginsDir);
        result.Summary["hasCitizenDir"] = Directory.Exists(citizenDir);

        // List plugins (common place for manual injections/modifications)
        var pluginFiles = ListFilesSafe(pluginsDir, max: 200);
        result.Summary["pluginFileCount"] = pluginFiles.Count;

        // List root/app suspicious files (by name) - metadata only
        var rootFiles = ListFilesSafe(fivemApp, max: 200, depth: 1);
        var dataFiles = ListFilesSafe(dataDir, max: 200, depth: 1);

        // Look for citizen/platform files of interest (metadata)
        var citizenFiles = ListFilesSafe(citizenDir, max: 200, depth: 2);

        // Check for common mod menus / injector artifacts by filename patterns in relevant dirs
        var suspiciousFiles = new List<Dictionary<string, object?>>();
        void CheckDirForSuspicious(string? dir, int depth = 1)
        {
            foreach (var f in ListFilesSafe(dir, max: 300, depth: depth))
            {
                ct.ThrowIfCancellationRequested();
                var name = Path.GetFileName(f);
                if (ScanContext.LooksSuspiciousName(name))
                {
                    var fi = SafeFileInfo(f);
                    var sig = SignatureUtil.Check(f);
                    suspiciousFiles.Add(new Dictionary<string, object?>
                    {
                        ["path"] = f,
                        ["name"] = name,
                        ["sizeBytes"] = fi?.Length,
                        ["lastWriteUtc"] = fi?.LastWriteTimeUtc.ToString("o"),
                        ["sha256"] = fi != null && fi.Length <= 100 * 1024 * 1024 ? HashUtil.Sha256File(f) : null,
                        ["signed"] = sig.IsSigned,
                        ["signer"] = sig.Subject
                    });
                }
            }
        }

        progress?.Report("Checking FiveM folders for suspicious filenames...");
        CheckDirForSuspicious(fivemRoot, depth: 1);
        CheckDirForSuspicious(fivemApp, depth: 1);
        CheckDirForSuspicious(pluginsDir, depth: 2);
        CheckDirForSuspicious(dataDir, depth: 1);

        // Flag non-standard plugins (any DLL in plugins is worth noting; not proof of cheating)
        var pluginDlls = pluginFiles.Where(f => string.Equals(Path.GetExtension(f), ".dll", StringComparison.OrdinalIgnoreCase)).ToList();
        foreach (var dll in pluginDlls.Take(30))
        {
            ct.ThrowIfCancellationRequested();
            var fi = SafeFileInfo(dll);
            var sig = SignatureUtil.Check(dll);
            var name = Path.GetFileName(dll);
            var isSusName = ScanContext.LooksSuspiciousName(name);
            result.Findings.Add(new FindingDto
            {
                Severity = isSusName ? "high" : "medium",
                Code = isSusName ? "FIVEM_PLUGIN_SUSPICIOUS_NAME" : "FIVEM_PLUGIN_PRESENT",
                Title = isSusName ? $"Suspicious FiveM plugin name: {name}" : $"FiveM plugin DLL present: {name}",
                Description = isSusName
                    ? "A DLL in the FiveM plugins folder has a name containing a keyword commonly associated with manipulation tools. Manual review required."
                    : "A DLL was found in the FiveM plugins folder. Plugins can be legitimate, but custom plugins should be reviewed in a competitive/forensic context.",
                Evidence = new Dictionary<string, object?>
                {
                    ["path"] = dll,
                    ["name"] = name,
                    ["sizeBytes"] = fi?.Length,
                    ["lastWriteUtc"] = fi?.LastWriteTimeUtc.ToString("o"),
                    ["sha256"] = fi != null && fi.Length <= 100 * 1024 * 1024 ? HashUtil.Sha256File(dll) : null,
                    ["signed"] = sig.IsSigned,
                    ["signatureValid"] = sig.IsValid,
                    ["signer"] = sig.Subject,
                    ["issuer"] = sig.Issuer
                }
            });
        }

        // Suspicious filename hits outside plugin list
        foreach (var s in suspiciousFiles)
        {
            var path = s.GetValueOrDefault("path")?.ToString();
            // avoid duplicating plugin dlls already reported
            if (path != null && pluginDlls.Contains(path, StringComparer.OrdinalIgnoreCase)) continue;
            result.Findings.Add(new FindingDto
            {
                Severity = "medium",
                Code = "FIVEM_SUSPICIOUS_FILENAME",
                Title = $"Suspicious filename in FiveM directory: {s.GetValueOrDefault("name")}",
                Description = "A file with a name associated with manipulation tooling was found in a FiveM-related directory. Manual review required.",
                Evidence = s
            });
        }

        // Collect basic logs/crash metadata (no content upload, just presence and timestamps)
        progress?.Report("Collecting FiveM logs/crash metadata...");
        var logFiles = ListFilesSafe(logsDir, max: 50, depth: 1)
            .Select(SafeFileInfo).Where(x => x != null).Cast<FileInfo>()
            .OrderByDescending(x => x.LastWriteTimeUtc).Take(20)
            .Select(x => new Dictionary<string, object?> { ["name"] = x.Name, ["path"] = x.FullName, ["sizeBytes"] = x.Length, ["lastWriteUtc"] = x.LastWriteTimeUtc.ToString("o") })
            .ToList();
        var crashFiles = ListFilesSafe(crashesDir, max: 50, depth: 2)
            .Select(SafeFileInfo).Where(x => x != null).Cast<FileInfo>()
            .OrderByDescending(x => x.LastWriteTimeUtc).Take(20)
            .Select(x => new Dictionary<string, object?> { ["name"] = x.Name, ["path"] = x.FullName, ["sizeBytes"] = x.Length, ["lastWriteUtc"] = x.LastWriteTimeUtc.ToString("o") })
            .ToList();

        result.Summary["logFileCount"] = logFiles.Count;
        result.Summary["crashFileCount"] = crashFiles.Count;
        result.Summary["suspiciousFilenameMatches"] = suspiciousFiles.Count;
        result.Summary["note"] = "FiveM scan collected metadata only (paths, sizes, timestamps, hashes/signatures for relevant files). No file contents, chat logs, or personal documents were uploaded.";

        // FiveM build info (CitizenFX.ini or similar) if present - metadata only
        var iniPath = Path.Combine(fivemApp, "CitizenFX.ini");
        if (File.Exists(iniPath))
        {
            try
            {
                var lines = File.ReadAllLines(iniPath).Take(50).ToList();
                result.Summary["citizenFxIniPresent"] = true;
                result.Summary["citizenFxIniPreview"] = string.Join("\n", lines.Where(l => !l.Contains("token", StringComparison.OrdinalIgnoreCase)));
            }
            catch { result.Summary["citizenFxIniPresent"] = true; }
        }

        result.Findings.Insert(0, new FindingDto
        {
            Severity = "informational",
            Code = "FIVEM_INVENTORY",
            Title = "FiveM forensic metadata collected",
            Description = "Collected FiveM installation metadata, plugin inventory, and recent log/crash file metadata.",
            Evidence = new Dictionary<string, object?>
            {
                ["root"] = fivemRoot,
                ["app"] = fivemApp,
                ["plugins"] = pluginFiles.Select(Path.GetFileName).Take(100).ToList(),
                ["recentLogs"] = logFiles,
                ["recentCrashes"] = crashFiles,
                ["dataDirSample"] = dataFiles.Select(Path.GetFileName).Take(60).ToList(),
                ["citizenDirSample"] = citizenFiles.Select(Path.GetFileName).Take(60).ToList(),
            }
        });

        // If there were no suspicious indicators at all, add an explicit info note
        if (!result.Findings.Any(f => f.Severity != "informational"))
        {
            result.Findings.Add(new FindingDto
            {
                Severity = "informational",
                Code = "FIVEM_NO_OBVIOUS_INDICATORS",
                Title = "No obvious FiveM filename-based indicators detected",
                Description = "No suspicious plugin names or known suspicious filename patterns were detected in the scanned FiveM directories. This is not a guarantee of integrity.",
                Evidence = new Dictionary<string, object?> { ["checked"] = true }
            });
        }

        return Task.FromResult(result);
    }

    private static List<string> ListFilesSafe(string? dir, int max = 200, int depth = 1)
    {
        var list = new List<string>();
        if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) return list;
        try
        {
            foreach (var f in EnumerateFilesSafe(dir, depth))
            {
                list.Add(f);
                if (list.Count >= max) break;
            }
        }
        catch { }
        return list;
    }

    private static IEnumerable<string> EnumerateFilesSafe(string root, int maxDepth)
    {
        var stack = new Stack<(string path, int depth)>();
        stack.Push((root, 0));
        while (stack.Count > 0)
        {
            var (path, depth) = stack.Pop();
            IEnumerable<string> files;
            try { files = Directory.EnumerateFiles(path); } catch { continue; }
            foreach (var f in files) yield return f;
            if (depth >= maxDepth) continue;
            IEnumerable<string> dirs;
            try { dirs = Directory.EnumerateDirectories(path); } catch { continue; }
            foreach (var d in dirs)
            {
                var name = Path.GetFileName(d);
                if (string.Equals(name, "cache", StringComparison.OrdinalIgnoreCase)) continue; // large
                stack.Push((d, depth + 1));
            }
        }
    }

    private static FileInfo? SafeFileInfo(string path)
    {
        try { return new FileInfo(path); } catch { return null; }
    }
}
