using System.Diagnostics;
using System.Text;
using System.Xml.Linq;
using HackHunter.Client.Models;
using HackHunter.Client.Services;

namespace HackHunter.Client.Scanners;

public class ScheduledTasksScanner : IScanner
{
    public string Key => "scheduled_tasks";
    public string Label => "Scheduled Tasks";

    public async Task<ModuleResult> ScanAsync(CancellationToken ct, IProgress<string>? progress = null)
    {
        var result = new ModuleResult { ModuleKey = Key };
        progress?.Report("Enumerating scheduled tasks...");

        var items = new List<Dictionary<string, object?>>();

        try
        {
            // Use schtasks for a no-admin, reliable listing. /FO CSV is easy to parse.
            var output = await RunProcessAsync("schtasks.exe", "/Query /FO CSV /V", ct);
            var lines = SplitCsvLines(output);
            if (lines.Count > 1)
            {
                var headers = ParseCsvLine(lines[0]);
                for (int i = 1; i < lines.Count; i++)
                {
                    ct.ThrowIfCancellationRequested();
                    var cols = ParseCsvLine(lines[i]);
                    if (cols.Count == 0) continue;
                    var row = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                    for (int c = 0; c < headers.Count && c < cols.Count; c++) row[headers[c]] = cols[c];

                    row.TryGetValue("TaskName", out var taskName);
                    row.TryGetValue("Task To Run", out var taskToRun);
                    row.TryGetValue("Status", out var status);
                    row.TryGetValue("Schedule Type", out var schedule);
                    row.TryGetValue("Run As User", out var runAs);
                    row.TryGetValue("Author", out var author);

                    var filePath = ExtractPath(taskToRun);
                    var sig = SignatureUtil.Check(filePath);

                    var entry = new Dictionary<string, object?>
                    {
                        ["name"] = taskName,
                        ["taskToRun"] = Truncate(taskToRun, 500),
                        ["filePath"] = filePath,
                        ["status"] = status,
                        ["schedule"] = schedule,
                        ["runAs"] = runAs,
                        ["author"] = author,
                        ["signed"] = sig.IsSigned,
                        ["signatureValid"] = sig.IsValid,
                        ["signer"] = sig.Subject
                    };
                    items.Add(entry);

                    bool nameSuspicious = ScanContext.LooksSuspiciousName(taskName) || ScanContext.LooksSuspiciousName(taskToRun);
                    bool inTemp = ScanContext.IsInTempOrUserWritable(filePath);
                    bool unsigned_ = !sig.IsSigned && !string.IsNullOrWhiteSpace(filePath);

                    if (nameSuspicious)
                    {
                        result.Findings.Add(new FindingDto
                        {
                            Severity = inTemp ? "high" : "medium",
                            Code = "TASK_SUSPICIOUS_NAME",
                            Title = $"Scheduled task with suspicious command/name: {taskName}",
                            Description = "A scheduled task references a name or command containing a keyword associated with game manipulation tooling. Manual review required.",
                            Evidence = entry
                        });
                    }
                    else if (unsigned_ && inTemp)
                    {
                        result.Findings.Add(new FindingDto
                        {
                            Severity = "low",
                            Code = "TASK_UNSIGNED_TEMP",
                            Title = $"Scheduled task runs unsigned file from user-writable location: {taskName}",
                            Description = "Scheduled task executes an unsigned binary from a user-writable location. Can be benign but warrants review.",
                            Evidence = entry
                        });
                    }
                }
            }
        }
        catch (Exception ex)
        {
            result.Summary["error"] = ex.Message;
            result.Findings.Add(new FindingDto
            {
                Severity = "informational",
                Code = "TASK_ENUM_ERROR",
                Title = "Scheduled task enumeration partially failed",
                Description = $"Could not fully enumerate scheduled tasks: {ex.Message}",
                Evidence = new Dictionary<string, object?> { ["error"] = ex.Message }
            });
        }

        result.Summary["taskCount"] = items.Count;
        result.Summary["suspiciousNameMatches"] = result.Findings.Count(f => f.Code == "TASK_SUSPICIOUS_NAME");
        result.Summary["note"] = "Task inventory collected via schtasks. Only metadata (name, command, signer, schedule) was recorded.";

        result.Findings.Insert(0, new FindingDto
        {
            Severity = "informational",
            Code = "TASK_INVENTORY",
            Title = "Scheduled tasks inventory collected",
            Description = $"Collected metadata for {items.Count} scheduled tasks.",
            Evidence = new Dictionary<string, object?> { ["tasks"] = items.Take(400).ToList() }
        });

        return result;
    }

    private static async Task<string> RunProcessAsync(string fileName, string args, CancellationToken ct)
    {
        var psi = new ProcessStartInfo
        {
            FileName = fileName,
            Arguments = args,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
            StandardOutputEncoding = Encoding.UTF8
        };
        using var p = Process.Start(psi) ?? throw new InvalidOperationException($"Failed to start {fileName}");
        var outputTask = p.StandardOutput.ReadToEndAsync(ct);
        var errTask = p.StandardError.ReadToEndAsync(ct);
        await p.WaitForExitAsync(ct);
        var output = await outputTask;
        _ = await errTask;
        return output;
    }

    private static List<string> SplitCsvLines(string s)
    {
        var lines = new List<string>();
        using var reader = new System.IO.StringReader(s);
        string? line;
        while ((line = reader.ReadLine()) != null)
        {
            if (!string.IsNullOrWhiteSpace(line)) lines.Add(line);
        }
        return lines;
    }

    // Minimal CSV parser for schtasks /FO CSV output
    private static List<string> ParseCsvLine(string line)
    {
        var res = new List<string>();
        if (line == null) return res;
        var sb = new StringBuilder();
        bool inQuotes = false;
        for (int i = 0; i < line.Length; i++)
        {
            char ch = line[i];
            if (inQuotes)
            {
                if (ch == '"')
                {
                    if (i + 1 < line.Length && line[i + 1] == '"') { sb.Append('"'); i++; }
                    else inQuotes = false;
                }
                else sb.Append(ch);
            }
            else
            {
                if (ch == '"') inQuotes = true;
                else if (ch == ',') { res.Add(sb.ToString()); sb.Clear(); }
                else sb.Append(ch);
            }
        }
        res.Add(sb.ToString());
        return res;
    }

    private static string? ExtractPath(string? command)
    {
        if (string.IsNullOrWhiteSpace(command)) return null;
        var s = command.Trim().Trim('"');
        if (string.Equals(s, "N/A", StringComparison.OrdinalIgnoreCase)) return null;
        if (s.StartsWith('"'))
        {
            var end = s.IndexOf('"', 1);
            if (end > 1) return s.Substring(1, end - 1);
        }
        // try to find an executable extension
        foreach (var ext in new[] { ".exe", ".bat", ".cmd", ".ps1", ".vbs" })
        {
            var idx = s.ToLowerInvariant().IndexOf(ext);
            if (idx >= 0) return s.Substring(0, idx + ext.Length).Trim().Trim('"');
        }
        return s.Split(' ').FirstOrDefault();
    }

    private static string? Truncate(string? s, int max) =>
        string.IsNullOrEmpty(s) ? s : (s.Length <= max ? s : s.Substring(0, max) + "...");
}
