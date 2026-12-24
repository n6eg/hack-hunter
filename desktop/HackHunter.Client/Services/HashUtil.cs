using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace HackHunter.Client.Services;

public static class HashUtil
{
    public static string? Sha256File(string path, long maxBytes = 200 * 1024 * 1024)
    {
        try
        {
            var fi = new FileInfo(path);
            if (!fi.Exists) return null;
            if (fi.Length > maxBytes) return $"SKIPPED_TOO_LARGE:{fi.Length}";
            using var stream = File.OpenRead(path);
            using var sha = SHA256.Create();
            var hash = sha.ComputeHash(stream);
            return Convert.ToHexString(hash).ToLowerInvariant();
        }
        catch
        {
            return null;
        }
    }

    public static string Sha256Text(string text)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(text));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
