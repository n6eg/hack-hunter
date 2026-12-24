using HackHunter.Client.Models;
using HackHunter.Client.Scanners;

namespace HackHunter.Client.Services;

public class ScanOrchestrator
{
    private readonly ApiClient _api;
    private readonly List<IScanner> _scanners;

    public event EventHandler<ScanProgressEventArgs>? Progress;
    public event EventHandler<string>? Log;

    public ScanOrchestrator(ApiClient api)
    {
        _api = api;
        _scanners = new List<IScanner>
        {
            new SystemInfoScanner(),
            new ProcessScanner(),
            new StartupScanner(),
            new ServicesScanner(),
            new ScheduledTasksScanner(),
            new FileIntegrityScanner(),
            new FiveMScanner(),
            new RecentActivityScanner(),
            new UsbHistoryScanner(),
        };
    }

    public IReadOnlyList<IScanner> Scanners => _scanners;

    public async Task<List<ModuleResult>> RunAsync(CancellationToken ct)
    {
        var results = new List<ModuleResult>();
        int total = _scanners.Count;
        int done = 0;

        for (int i = 0; i < _scanners.Count; i++)
        {
            ct.ThrowIfCancellationRequested();
            var scanner = _scanners[i];
            var percent = (int)Math.Round((double)done / total * 100);
            Emit(scanner.Key, scanner.Label, "starting", percent, $"Starting {scanner.Label}...");
            Log?.Invoke(this, $"[{DateTime.Now:HH:mm:ss}] Starting: {scanner.Label}");

            try
            {
                await _api.StartModuleAsync(scanner.Key);
            }
            catch (Exception ex)
            {
                // Non-fatal: keep scanning locally even if status update fails
                Log?.Invoke(this, $"[WARN] Could not report module start: {ex.Message}");
            }

            ModuleResult result;
            try
            {
                var progress = new Progress<string>(msg =>
                {
                    Log?.Invoke(this, $"[{DateTime.Now:HH:mm:ss}] {msg}");
                });
                result = await scanner.ScanAsync(ct, progress);
                if (string.IsNullOrWhiteSpace(result.Status)) result.Status = "done";
            }
            catch (OperationCanceledException) { throw; }
            catch (Exception ex)
            {
                result = new ModuleResult
                {
                    ModuleKey = scanner.Key,
                    Status = "error",
                    Summary = new Dictionary<string, object?> { ["error"] = ex.Message },
                    Findings = new List<FindingDto>
                    {
                        new FindingDto
                        {
                            Severity = "informational",
                            Code = "MODULE_ERROR",
                            Title = $"{scanner.Label} failed",
                            Description = $"The module encountered an error: {ex.Message}",
                            Evidence = new Dictionary<string, object?> { ["error"] = ex.Message }
                        }
                    }
                };
                Log?.Invoke(this, $"[ERROR] {scanner.Label}: {ex.Message}");
            }

            results.Add(result);

            try
            {
                await _api.CompleteModuleAsync(result);
            }
            catch (Exception ex)
            {
                Log?.Invoke(this, $"[WARN] Could not upload module result ({scanner.Label}): {ex.Message}");
                // Try to at least post an event so the server has a trace
                try { await _api.PostEventAsync("warn", scanner.Key, $"Client failed to upload module result: {ex.Message}"); } catch { }
            }

            done++;
            percent = (int)Math.Round((double)done / total * 100);
            Emit(scanner.Key, scanner.Label, result.Status == "error" ? "error" : "done", percent,
                $"{scanner.Label} completed ({result.Findings.Count} finding(s)).", result.Findings.Count);
            Log?.Invoke(this, $"[{DateTime.Now:HH:mm:ss}] Completed: {scanner.Label} — {result.Findings.Count} finding(s), status={result.Status}");
        }

        return results;
    }

    private void Emit(string key, string label, string state, int percent, string message, int findingsCount = 0)
    {
        Progress?.Invoke(this, new ScanProgressEventArgs
        {
            ModuleKey = key,
            ModuleLabel = label,
            State = state,
            Percent = percent,
            Message = message,
            FindingsCount = findingsCount
        });
    }
}
