using System.Management;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using HackHunter.Client.Models;
using Microsoft.Win32;

namespace HackHunter.Client.Services;

public static class SystemInfoCollector
{
    public static DeviceInfo Collect()
    {
        return new DeviceInfo(
            Hostname: Environment.MachineName,
            Username: Environment.UserName,
            OsVersion: RuntimeInformation.OSDescription,
            OsBuild: Environment.OSVersion.Version.ToString(),
            Architecture: RuntimeInformation.OSArchitecture.ToString(),
            Cpu: GetCpuName(),
            RamGb: GetRamGb(),
            Gpu: GetGpuName(),
            IpLocal: GetLocalIp(),
            AgentVersion: typeof(SystemInfoCollector).Assembly.GetName().Version?.ToString() ?? "1.0.0"
        );
    }

    private static string? GetCpuName()
    {
        try
        {
            using var searcher = new ManagementObjectSearcher("SELECT Name FROM Win32_Processor");
            foreach (var obj in searcher.Get())
                return obj["Name"]?.ToString()?.Trim();
        }
        catch { }
        return null;
    }

    private static double? GetRamGb()
    {
        try
        {
            using var searcher = new ManagementObjectSearcher("SELECT TotalPhysicalMemory FROM Win32_ComputerSystem");
            foreach (var obj in searcher.Get())
            {
                if (obj["TotalPhysicalMemory"] is ulong bytes)
                    return Math.Round(bytes / 1024d / 1024d / 1024d, 2);
            }
        }
        catch { }
        return null;
    }

    private static string? GetGpuName()
    {
        try
        {
            using var searcher = new ManagementObjectSearcher("SELECT Name FROM Win32_VideoController");
            foreach (var obj in searcher.Get())
            {
                var name = obj["Name"]?.ToString();
                if (!string.IsNullOrWhiteSpace(name)) return name;
            }
        }
        catch { }
        return null;
    }

    private static string? GetLocalIp()
    {
        try
        {
            var host = Dns.GetHostEntry(Dns.GetHostName());
            foreach (var ip in host.AddressList)
            {
                if (ip.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(ip))
                    return ip.ToString();
            }
        }
        catch { }
        return null;
    }

    public static List<Dictionary<string, object?>> GetInstalledSoftware()
    {
        var results = new List<Dictionary<string, object?>>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        string[] roots = {
            @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
            @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"
        };

        foreach (var root in roots)
        {
            ReadUninstallKey(Registry.LocalMachine, root, results, seen);
            ReadUninstallKey(Registry.CurrentUser, root, results, seen);
        }

        return results.OrderBy(x => x.GetValueOrDefault("name")?.ToString()).ToList();
    }

    private static void ReadUninstallKey(RegistryKey hive, string path, List<Dictionary<string, object?>> results, HashSet<string> seen)
    {
        try
        {
            using var key = hive.OpenSubKey(path);
            if (key == null) return;
            foreach (var subName in key.GetSubKeyNames())
            {
                try
                {
                    using var sub = key.OpenSubKey(subName);
                    if (sub == null) continue;
                    var name = sub.GetValue("DisplayName")?.ToString();
                    if (string.IsNullOrWhiteSpace(name)) continue;
                    var version = sub.GetValue("DisplayVersion")?.ToString();
                    var publisher = sub.GetValue("Publisher")?.ToString();
                    var installDate = sub.GetValue("InstallDate")?.ToString();
                    var identity = $"{name}|{version}|{publisher}";
                    if (!seen.Add(identity)) continue;
                    // Only metadata - no product keys, no user docs
                    results.Add(new Dictionary<string, object?>
                    {
                        ["name"] = name,
                        ["version"] = version,
                        ["publisher"] = publisher,
                        ["installDate"] = installDate
                    });
                }
                catch { }
            }
        }
        catch { }
    }
}
