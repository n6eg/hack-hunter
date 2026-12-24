using System.Diagnostics;
using System.Security.Cryptography.X509Certificates;

namespace HackHunter.Client.Services;

public static class SignatureUtil
{
    public record SigInfo(bool IsSigned, bool IsValid, string? Subject, string? Issuer, string? Thumbprint, string? Error);

    public static SigInfo Check(string? filePath)
    {
        if (string.IsNullOrWhiteSpace(filePath)) return new SigInfo(false, false, null, null, null, "No path");
        try
        {
            // X509Certificate.CreateFromSignedFile works for Authenticode-signed files
            var cert = X509Certificate2.CreateFromSignedFile(filePath);
            var cert2 = new X509Certificate2(cert);
            bool valid = false;
            try
            {
                using var chain = new X509Chain();
                chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck; // offline-safe
                chain.ChainPolicy.RevocationFlag = X509RevocationFlag.ExcludeRoot;
                valid = chain.Build(cert2);
            }
            catch { valid = false; }

            return new SigInfo(
                IsSigned: true,
                IsValid: valid,
                Subject: cert2.Subject,
                Issuer: cert2.Issuer,
                Thumbprint: cert2.Thumbprint,
                Error: null
            );
        }
        catch (Exception ex)
        {
            // unsigned or unreadable
            var msg = ex.Message;
            if (msg.Contains("Cannot find the requested object", StringComparison.OrdinalIgnoreCase) ||
                msg.Contains("No signature was present", StringComparison.OrdinalIgnoreCase))
            {
                return new SigInfo(false, false, null, null, null, null);
            }
            return new SigInfo(false, false, null, null, null, msg);
        }
    }

    public static string? GetFileVersion(string? filePath)
    {
        if (string.IsNullOrWhiteSpace(filePath)) return null;
        try
        {
            var info = FileVersionInfo.GetVersionInfo(filePath);
            var parts = new List<string>();
            if (!string.IsNullOrWhiteSpace(info.ProductName)) parts.Add(info.ProductName);
            if (!string.IsNullOrWhiteSpace(info.FileVersion)) parts.Add(info.FileVersion);
            if (!string.IsNullOrWhiteSpace(info.CompanyName)) parts.Add($"({info.CompanyName})");
            return parts.Count > 0 ? string.Join(" ", parts) : null;
        }
        catch { return null; }
    }
}
