using System.IO;
using System.Text;
using System.Text.Json;
using HackHunter.Client.Models;

namespace HackHunter.Client.Services;

public static class LocalReportWriter
{
    public static string GetReportDirectory(string scanId)
    {
        var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HackHunter", "Reports", Sanitize(scanId));
        Directory.CreateDirectory(dir);
        return dir;
    }

    public static string WriteJsonReport(string scanId, object report)
    {
        var dir = GetReportDirectory(scanId);
        var path = Path.Combine(dir, $"hack-hunter-{Sanitize(scanId)}.json");
        var json = JsonSerializer.Serialize(report, new JsonSerializerOptions { WriteIndented = true });
        File.WriteAllText(path, json, Encoding.UTF8);
        return path;
    }

    public static string WriteHtmlReport(string scanId, ScanInfo scan, DeviceInfo device, List<ModuleResult> modules, DateTime startedUtc, DateTime completedUtc)
    {
        var dir = GetReportDirectory(scanId);
        var path = Path.Combine(dir, $"hack-hunter-{Sanitize(scanId)}.html");
        var sb = new StringBuilder();

        var totalFindings = modules.Sum(m => m.Findings.Count);
        var counts = new Dictionary<string, int> { ["critical"] = 0, ["high"] = 0, ["medium"] = 0, ["low"] = 0, ["informational"] = 0 };
        foreach (var f in modules.SelectMany(m => m.Findings))
            if (counts.ContainsKey(f.Severity)) counts[f.Severity]++;

        string risk = ComputeRiskLabel(counts);
        string riskColor = risk switch { "critical" => "#ff4d5e", "high" => "#ff8a4c", "medium" => "#f5c451", "low" => "#3dd68c", _ => "#90a4ae" };

        sb.AppendLine("<!doctype html><html lang='en'><head><meta charset='utf-8'/>");
        sb.AppendLine($"<title>Hack Hunter Report - {Html(scanId)}</title>");
        sb.AppendLine("<style>");
        sb.AppendLine("body{font-family:Segoe UI,Arial,sans-serif;background:#0b0b0d;color:#f2f2f3;margin:0;padding:32px;line-height:1.5;}");
        sb.AppendLine(".wrap{max-width:1100px;margin:0 auto;}");
        sb.AppendLine(".brand{font-size:28px;font-weight:800;letter-spacing:1px;margin-bottom:4px;} .brand span{color:#e53935;}");
        sb.AppendLine(".sub{color:#a4a4ad;margin-bottom:24px;}");
        sb.AppendLine(".card{background:#141417;border:1px solid #2a2a33;border-radius:10px;padding:20px;margin-bottom:16px;}");
        sb.AppendLine(".grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;}");
        sb.AppendLine(".label{font-size:11px;color:#a4a4ad;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px;}");
        sb.AppendLine(".value{font-size:14px;color:#f2f2f3;word-break:break-word;}");
        sb.AppendLine(".pill{display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;border:1px solid rgba(255,255,255,0.1);}");
        sb.AppendLine("table{width:100%;border-collapse:collapse;font-size:13px;} th,td{padding:10px 8px;border-bottom:1px solid #2a2a33;text-align:left;vertical-align:top;} th{color:#a4a4ad;font-size:11px;text-transform:uppercase;letter-spacing:.5px;}");
        sb.AppendLine(".sev{font-weight:700;text-transform:uppercase;font-size:11px;}");
        sb.AppendLine(".muted{color:#a4a4ad;} pre{white-space:pre-wrap;word-break:break-word;background:#0d0d10;border:1px solid #2a2a33;padding:10px;border-radius:6px;font-size:11px;color:#cfcfd6;}");
        sb.AppendLine(".disclaimer{font-size:12px;color:#a4a4ad;line-height:1.7;}");
        sb.AppendLine("@media print{body{background:#fff;color:#111;} .card{background:#fff;border-color:#ddd;} .muted,.label,.disclaimer{color:#555;} .value{color:#111;} th,td{border-color:#ddd;} pre{background:#f7f7f7;color:#222;border-color:#ddd;}}");
        sb.AppendLine("</style></head><body><div class='wrap'>");
        sb.AppendLine("<div class='brand'>HACK <span>HUNTER</span></div>");
        sb.AppendLine("<div class='sub'>Consent-based forensic scan report (local copy)</div>");

        sb.AppendLine("<div class='card'><h2 style='margin:0 0 14px 0;font-size:16px;'>Scan Summary</h2><div class='grid'>");
        Meta(sb, "Scan ID", scanId);
        Meta(sb, "Status", "COMPLETED");
        Meta(sb, "Discord User", $"{scan.DiscordUsername} ({scan.DiscordUserId})");
        Meta(sb, "Risk (local summary)", risk.ToUpperInvariant(), riskColor);
        Meta(sb, "Started (UTC)", startedUtc.ToString("u"));
        Meta(sb, "Completed (UTC)", completedUtc.ToString("u"));
        Meta(sb, "Duration", $"{Math.Max(0, (completedUtc - startedUtc).TotalSeconds):0}s");
        Meta(sb, "Total Findings", totalFindings.ToString());
        Meta(sb, "Hostname", device.Hostname);
        Meta(sb, "OS", device.OsVersion);
        Meta(sb, "User", device.Username);
        Meta(sb, "Agent Version", device.AgentVersion);
        sb.AppendLine("</div></div>");

        sb.AppendLine("<div class='card'><h2 style='margin:0 0 14px 0;font-size:16px;'>Severity Counts</h2>");
        sb.AppendLine($"<p>Critical: <strong>{counts["critical"]}</strong> &nbsp;|&nbsp; High: <strong>{counts["high"]}</strong> &nbsp;|&nbsp; Medium: <strong>{counts["medium"]}</strong> &nbsp;|&nbsp; Low: <strong>{counts["low"]}</strong> &nbsp;|&nbsp; Informational: <strong>{counts["informational"]}</strong></p>");
        sb.AppendLine("<p class='disclaimer'>Risk is an aggregated, conservative summary. A single indicator is not sufficient to determine wrongdoing.</p></div>");

        sb.AppendLine("<div class='card'><h2 style='margin:0 0 14px 0;font-size:16px;'>Modules</h2><table><thead><tr><th>Module</th><th>Status</th><th>Findings</th><th>Summary</th></tr></thead><tbody>");
        foreach (var m in modules)
        {
            var summary = string.Join("; ", m.Summary.Take(5).Select(kv => $"{kv.Key}={FormatVal(kv.Value)}"));
            sb.AppendLine($"<tr><td>{Html(m.ModuleKey)}</td><td>{Html(m.Status)}</td><td>{m.Findings.Count}</td><td class='muted'>{Html(summary)}</td></tr>");
        }
        sb.AppendLine("</tbody></table></div>");

        sb.AppendLine("<div class='card'><h2 style='margin:0 0 14px 0;font-size:16px;'>Findings</h2>");
        if (totalFindings == 0)
        {
            sb.AppendLine("<p class='muted'>No indicators were recorded.</p>");
        }
        else
        {
            sb.AppendLine("<table><thead><tr><th>Severity</th><th>Module</th><th>Title</th><th>Description</th></tr></thead><tbody>");
            foreach (var m in modules)
            {
                foreach (var f in m.Findings)
                {
                    var color = f.Severity switch { "critical" => "#ff4d5e", "high" => "#ff8a4c", "medium" => "#f5c451", "low" => "#3dd68c", _ => "#90a4ae" };
                    sb.AppendLine("<tr>");
                    sb.AppendLine($"<td class='sev' style='color:{color}'>{Html(f.Severity)}</td>");
                    sb.AppendLine($"<td class='muted'>{Html(m.ModuleKey)}</td>");
                    sb.AppendLine($"<td>{Html(f.Title)}<div class='muted' style='font-size:11px;margin-top:4px'>{Html(f.Code)}</div></td>");
                    sb.AppendLine($"<td>{Html(f.Description)}");
                    if (f.Evidence != null && f.Evidence.Count > 0)
                    {
                        var ev = JsonSerializer.Serialize(f.Evidence, new JsonSerializerOptions { WriteIndented = true });
                        if (ev.Length > 4000) ev = ev.Substring(0, 4000) + "\n... (truncated)";
                        sb.AppendLine($"<details style='margin-top:8px'><summary class='muted'>Evidence</summary><pre>{Html(ev)}</pre></details>");
                    }
                    sb.AppendLine("</td></tr>");
                }
            }
            sb.AppendLine("</tbody></table>");
        }
        sb.AppendLine("</div>");

        sb.AppendLine("<div class='card'><h2 style='margin:0 0 10px 0;font-size:16px;'>Disclaimer</h2>");
        sb.AppendLine("<p class='disclaimer'>This report was generated locally by the Hack Hunter desktop scanner with explicit device-owner consent. It contains technical metadata and forensic indicators only. ");
        sb.AppendLine("No passwords, browser credentials, personal documents, or unrelated private data were collected. No files were modified or deleted. ");
        sb.AppendLine("Indicators are contextual signals and must be reviewed by a qualified administrator. No single indicator is sufficient to determine wrongdoing.</p></div>");

        sb.AppendLine("</div></body></html>");

        File.WriteAllText(path, sb.ToString(), Encoding.UTF8);
        return path;
    }

    private static void Meta(StringBuilder sb, string label, string? value, string? color = null)
    {
        var style = color != null ? $" style='color:{color};font-weight:700'" : "";
        sb.AppendLine($"<div><div class='label'>{Html(label)}</div><div class='value'{style}>{Html(value ?? "—")}</div></div>");
    }

    private static string Html(string? s) => System.Net.WebUtility.HtmlEncode(s ?? "");

    private static string FormatVal(object? v)
    {
        if (v == null) return "null";
        if (v is string or bool or int or long or double or float or decimal) return v.ToString() ?? "";
        return "[object]";
    }

    private static string ComputeRiskLabel(Dictionary<string, int> counts)
    {
        int nonInfo = counts["critical"] + counts["high"] + counts["medium"] + counts["low"];
        if (nonInfo == 0) return "informational";
        if (counts["critical"] >= 2) return "critical";
        if (counts["critical"] >= 1 && counts["high"] >= 2) return "high";
        if (counts["high"] >= 3) return "high";
        if (counts["high"] >= 1 || counts["medium"] >= 3) return "medium";
        return "low";
    }

    private static string Sanitize(string s)
    {
        foreach (var c in Path.GetInvalidFileNameChars()) s = s.Replace(c, '_');
        return s;
    }
}
