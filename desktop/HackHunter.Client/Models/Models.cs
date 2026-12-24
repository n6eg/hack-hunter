using System.Text.Json.Serialization;

namespace HackHunter.Client.Models;

public record ActivateRequest(
    [property: JsonPropertyName("licenseKey")] string LicenseKey,
    [property: JsonPropertyName("deviceSessionId")] string DeviceSessionId,
    [property: JsonPropertyName("consent")] bool Consent,
    [property: JsonPropertyName("consentTextVersion")] string ConsentTextVersion,
    [property: JsonPropertyName("deviceInfo")] DeviceInfo DeviceInfo
);

public record DeviceInfo(
    [property: JsonPropertyName("hostname")] string? Hostname,
    [property: JsonPropertyName("username")] string? Username,
    [property: JsonPropertyName("osVersion")] string? OsVersion,
    [property: JsonPropertyName("osBuild")] string? OsBuild,
    [property: JsonPropertyName("architecture")] string? Architecture,
    [property: JsonPropertyName("cpu")] string? Cpu,
    [property: JsonPropertyName("ramGb")] double? RamGb,
    [property: JsonPropertyName("gpu")] string? Gpu,
    [property: JsonPropertyName("ipLocal")] string? IpLocal,
    [property: JsonPropertyName("agentVersion")] string? AgentVersion
);

public record ActivateResponse(
    [property: JsonPropertyName("token")] string Token,
    [property: JsonPropertyName("scan")] ScanInfo Scan,
    [property: JsonPropertyName("modules")] List<ModuleInfo> Modules,
    [property: JsonPropertyName("resumed")] bool Resumed
);

public record ScanInfo(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("discordUsername")] string? DiscordUsername,
    [property: JsonPropertyName("discordUserId")] string? DiscordUserId,
    [property: JsonPropertyName("expiresAt")] string? ExpiresAt,
    [property: JsonPropertyName("createdAt")] string? CreatedAt
);

public record ModuleInfo(
    [property: JsonPropertyName("key")] string Key,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("findingsCount")] int FindingsCount
);

public record ApiError(
    [property: JsonPropertyName("error")] string? Error
);

public class FindingDto
{
    [JsonPropertyName("severity")] public string Severity { get; set; } = "informational"; // informational|low|medium|high|critical
    [JsonPropertyName("code")] public string Code { get; set; } = "GENERIC";
    [JsonPropertyName("title")] public string Title { get; set; } = "";
    [JsonPropertyName("description")] public string Description { get; set; } = "";
    [JsonPropertyName("evidence")] public Dictionary<string, object?>? Evidence { get; set; }
}

public class ModuleResult
{
    public string ModuleKey { get; set; } = "";
    public string Status { get; set; } = "done"; // done|error|skipped
    public Dictionary<string, object?> Summary { get; set; } = new();
    public List<FindingDto> Findings { get; set; } = new();
}

public class ScanProgressEventArgs : EventArgs
{
    public string ModuleKey { get; init; } = "";
    public string ModuleLabel { get; init; } = "";
    public string State { get; init; } = ""; // starting|done|error
    public int Percent { get; init; }
    public string? Message { get; init; }
    public int FindingsCount { get; init; }
}
