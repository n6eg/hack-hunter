using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using HackHunter.Client.Models;

namespace HackHunter.Client.Services;

public class ApiClient
{
    private readonly HttpClient _http;
    private readonly JsonSerializerOptions _json = new() { PropertyNameCaseInsensitive = true };
    private string? _scanToken;

    public string BaseUrl { get; }

    public ApiClient(string baseUrl)
    {
        BaseUrl = baseUrl.TrimEnd('/');
        _http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
    }

    public void SetScanToken(string token) => _scanToken = token;

    private void AddAuth(HttpRequestMessage req)
    {
        if (!string.IsNullOrWhiteSpace(_scanToken))
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _scanToken);
    }

    private async Task<T> SendAsync<T>(HttpRequestMessage req)
    {
        AddAuth(req);
        using var res = await _http.SendAsync(req);
        var body = await res.Content.ReadAsStringAsync();
        if (!res.IsSuccessStatusCode)
        {
            string msg = $"HTTP {(int)res.StatusCode}";
            try
            {
                var err = JsonSerializer.Deserialize<ApiError>(body, _json);
                if (!string.IsNullOrWhiteSpace(err?.Error)) msg = err.Error!;
            }
            catch { /* ignore */ }
            throw new InvalidOperationException(msg);
        }
        var data = JsonSerializer.Deserialize<T>(body, _json);
        if (data == null) throw new InvalidOperationException("Empty response from server.");
        return data;
    }

    private StringContent JsonBody(object payload) =>
        new(JsonSerializer.Serialize(payload, _json), Encoding.UTF8, "application/json");

    public async Task<ActivateResponse> ActivateAsync(ActivateRequest request)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, $"{BaseUrl}/api/agent/activate") { Content = JsonBody(request) };
        // no auth on activate
        using var res = await _http.SendAsync(req);
        var body = await res.Content.ReadAsStringAsync();
        if (!res.IsSuccessStatusCode)
        {
            string msg = $"HTTP {(int)res.StatusCode}";
            try { var err = JsonSerializer.Deserialize<ApiError>(body, _json); if (!string.IsNullOrWhiteSpace(err?.Error)) msg = err.Error!; } catch { }
            throw new InvalidOperationException(msg);
        }
        var data = JsonSerializer.Deserialize<ActivateResponse>(body, _json) ?? throw new InvalidOperationException("Invalid server response.");
        _scanToken = data.Token;
        return data;
    }

    public async Task PostEventAsync(string level, string category, string message, object? data = null)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, $"{BaseUrl}/api/agent/events")
        {
            Content = JsonBody(new { level, category, message, data })
        };
        await SendAsync<JsonElement>(req);
    }

    public async Task StartModuleAsync(string moduleKey)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, $"{BaseUrl}/api/agent/modules/start")
        {
            Content = JsonBody(new { moduleKey })
        };
        await SendAsync<JsonElement>(req);
    }

    public async Task CompleteModuleAsync(ModuleResult result)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, $"{BaseUrl}/api/agent/modules/complete")
        {
            Content = JsonBody(new
            {
                moduleKey = result.ModuleKey,
                status = result.Status,
                summary = result.Summary,
                findings = result.Findings
            })
        };
        await SendAsync<JsonElement>(req);
    }

    public async Task CompleteScanAsync(DeviceInfo deviceInfo)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, $"{BaseUrl}/api/agent/complete")
        {
            Content = JsonBody(new { deviceInfo })
        };
        await SendAsync<JsonElement>(req);
    }

    public async Task FailScanAsync(string reason)
    {
        try
        {
            var req = new HttpRequestMessage(HttpMethod.Post, $"{BaseUrl}/api/agent/fail")
            {
                Content = JsonBody(new { reason })
            };
            await SendAsync<JsonElement>(req);
        }
        catch { /* best effort */ }
    }
}
