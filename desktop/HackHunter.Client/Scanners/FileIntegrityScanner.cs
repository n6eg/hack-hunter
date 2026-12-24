using System.IO;
using HackHunter.Client.Models;
using HackHunter.Client.Services;

namespace HackHunter.Client.Scanners;

public class FileIntegrityScanner : IScanner
{
    public string Key => "file_integrity";
    public string Label => "File Integrity Analysis";

    // Only scan known-relevant locations (FiveM + its common process dirs). No broad disk sweep.
    private static readonly string[] TargetExtensions = [".exe", ".dll"];

    public Task<ModuleResult> ScanAsync(CancellationToken ct, IProgress<string>? progress = null)
    {
        var result = new ModuleResult { ModuleKey = Key };
        progress?.Report("Hashing and checking signatures of relevant binaries...");

        var targets = CollectTargets();
        result.Summary["targetCount"] = targets.Count;

        int hashed = 0, signed = 0, unsignedCount = 0, suspicious = 0;
        var records = new List<Dictionary<string, object?>>();

        foreach (var path in targets)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                var fi = new FileInfo(path);
                if (!fi.Exists) continue;
                progress?.Report($"Hashing {fi.Name}...");

                var sig = SignatureUtil.Check(path);
                string? sha256 = null;
                // Only hash reasonably sized files
                if (fi.Length <= 200 * 1024 * 1024)
                {
                    sha256 = HashUtil.Sha256File(path);
                    if (sha256 != null && !sha256.StartsWith("SKIPPED_")) hashed++;
                }
                if (sig.IsSigned) signed++; else unsignedCount++;

                var rec = new Dictionary<string, object?>
                {
                    ["path"] = path,
                    ["name"] = fi.Name,
                    ["sizeBytes"] = fi.Length,
                    ["lastWriteUtc"] = fi.LastWriteTimeUtc.ToString("o"),
                    ["sha256"] = sha256,
                    ["signed"] = sig.IsSigned,
                    ["signatureValid"] = sig.IsValid,
                    ["signer"] = sig.Subject,
                    ["issuer"] = sig.Issuer
                };
                records.Add(rec);

                bool nameSuspicious = ScanContext.LooksSuspiciousName(fi.Name);
                bool inTemp = ScanContext.IsInTempOrUserWritable(path);
                if (nameSuspicious)
                {
                    suspicious++;
                    result.Findings.Add(new FindingDto
                    {
                        Severity = inTemp ? "high" : "medium",
                        Code = "FILE_SUSPICIOUS_NAME",
                        Title = $"Suspicious-named binary: {fi.Name}",
                        Description = "A binary in a scan-relevant location has a name containing a keyword commonly associated with manipulation tools. Name-based indicator only; verify origin and signature.",
                        Evidence = rec
                    });
                }
                else if (!sig.IsSigned && inTemp)
                {
                    suspicious++;
                    result.Findings.Add(new FindingDto
                    {
                        Severity = "low",
                        Code = "FILE_UNSIGNED_USER_WRITABLE",
                        Title = $"Unsigned binary in user-writable location: {fi.Name}",
                        Description = "An unsigned binary was found in a user-writable location relevant to the scan. May be benign but warrants review.",
                        Evidence = rec
                    });
                }
            }
            catch { /* skip inaccessible file */ }
        }

        result.Summary["hashedCount"] = hashed;
        result.Summary["signedCount"] = signed;
        result.Summary["unsignedCount"] = unsignedCount;
        result.Summary["suspiciousCount"] = suspicious;
        result.Summary["note"] = "Integrity scan targeted FiveM-related directories and known-relevant locations. It did not scan the entire disk and did not modify any files.";

        result.Findings.Insert(0, new FindingDto
        {
            Severity = "informational",
            Code = "FILE_INVENTORY",
            Title = "File integrity metadata collected",
            Description = $"Collected hash/signature metadata for {records.Count} relevant binaries.",
            Evidence = new Dictionary<string, object?> { ["files"] = records.Take(300).ToList() }
        });

        return Task.FromResult(result);
    }

    private static List<string> CollectTargets()
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var list = new List<string>();

        void AddFile(string path)
        {
            if (string.IsNullOrWhiteSpace(path)) return;
            if (!File.Exists(path)) return;
            var ext = Path.GetExtension(path);
            if (!TargetExtensions.Contains(ext, StringComparer.OrdinalIgnoreCase)) return;
            if (set.Add(path)) list.Add(path);
        }

        void AddDir(string? dir, int maxDepth = 2, int maxFiles = 250)
        {
            if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) return;
            int count = 0;
            try
            {
                foreach (var file in EnumerateFilesSafe(dir, maxDepth))
                {
                    AddFile(file);
                    count++;
                    if (count >= maxFiles) break;
                }
            }
            catch { }
        }

        var fivemApp = ScanContext.ResolveFiveMApp();
        if (fivemApp != null)
        {
            // Core FiveM executables
            AddFile(Path.Combine(fivemApp, "FiveM.exe"));
            AddFile(Path.Combine(fivemApp, "FiveM_Diagnostic.exe"));
            AddFile(Path.Combine(fivemApp, "FiveM_b2699_GTAProcess.exe")); // example; real names vary
            // Scan common subdirs but cap file count
            AddDir(fivemApp, maxDepth: 1, maxFiles: 120);
            AddDir(Path.Combine(fivemApp, "data"), maxDepth: 2, maxFiles: 150);
            AddDir(Path.Combine(fivemApp, "plugins"), maxDepth: 2, maxFiles: 150);
            AddDir(Path.Combine(fivemApp, "citizen"), maxDepth: 1, maxFiles: 80);
        }

        // Also look at FiveM root for obvious suspicious binaries
        var fivemRoot = Path.Combine(ScanContext.LocalAppData, "FiveM");
        AddDir(fivemRoot, maxDepth: 1, maxFiles: 60);

        // GTA V folder is NOT scanned (could be large and not always accessible). Only FiveM-relevant.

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
                // skip huge/noisy dirs
                var name = Path.GetFileName(d);
                if (string.Equals(name, "cache", StringComparison.OrdinalIgnoreCase)) continue;
                if (string.Equals(name, "crashes", StringComparison.OrdinalIgnoreCase)) continue;
                if (string.Equals(name, "logs", StringComparison.OrdinalIgnoreCase)) continue;
                stack.Push((d, depth + 1));
            }
        }
    }
}
