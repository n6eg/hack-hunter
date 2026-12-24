using Microsoft.Win32;
using HackHunter.Client.Models;

namespace HackHunter.Client.Scanners;

public class UsbHistoryScanner : IScanner
{
    public string Key => "usb_history";
    public string Label => "USB History";

    public Task<ModuleResult> ScanAsync(CancellationToken ct, IProgress<string>? progress = null)
    {
        var result = new ModuleResult { ModuleKey = Key };
        progress?.Report("Reading USB device history (registry metadata)...");

        var items = new List<Dictionary<string, object?>>();

        try
        {
            // USBSTOR: storage devices (USB drives etc.) - metadata only
            const string usbstorPath = @"SYSTEM\CurrentControlSet\Enum\USBSTOR";
            using var usbstor = Registry.LocalMachine.OpenSubKey(usbstorPath);
            if (usbstor != null)
            {
                foreach (var deviceClass in usbstor.GetSubKeyNames())
                {
                    ct.ThrowIfCancellationRequested();
                    using var classKey = usbstor.OpenSubKey(deviceClass);
                    if (classKey == null) continue;
                    foreach (var instanceId in classKey.GetSubKeyNames())
                    {
                        ct.ThrowIfCancellationRequested();
                        using var instKey = classKey.OpenSubKey(instanceId);
                        if (instKey == null) continue;
                        var friendly = instKey.GetValue("FriendlyName")?.ToString();
                        var mfg = instKey.GetValue("Mfg")?.ToString();
                        var service = instKey.GetValue("Service")?.ToString();
                        var desc = instKey.GetValue("DeviceDesc")?.ToString();
                        items.Add(new Dictionary<string, object?>
                        {
                            ["source"] = "USBSTOR",
                            ["deviceClass"] = deviceClass,
                            ["instanceId"] = instanceId,
                            ["friendlyName"] = friendly,
                            ["manufacturer"] = mfg,
                            ["description"] = CleanDesc(desc),
                            ["service"] = service
                        });
                    }
                }
            }

            // USB device list (broader, includes non-storage). Keep limited.
            const string usbPath = @"SYSTEM\CurrentControlSet\Enum\USB";
            using var usb = Registry.LocalMachine.OpenSubKey(usbPath);
            if (usb != null)
            {
                int count = 0;
                foreach (var vidPid in usb.GetSubKeyNames())
                {
                    ct.ThrowIfCancellationRequested();
                    using var vpKey = usb.OpenSubKey(vidPid);
                    if (vpKey == null) continue;
                    foreach (var inst in vpKey.GetSubKeyNames())
                    {
                        ct.ThrowIfCancellationRequested();
                        using var instKey = vpKey.OpenSubKey(inst);
                        if (instKey == null) continue;
                        var service = instKey.GetValue("Service")?.ToString();
                        var desc = instKey.GetValue("DeviceDesc")?.ToString();
                        items.Add(new Dictionary<string, object?>
                        {
                            ["source"] = "USB",
                            ["vidPid"] = vidPid,
                            ["instanceId"] = inst,
                            ["description"] = CleanDesc(desc),
                            ["service"] = service
                        });
                        count++;
                        if (count >= 200) break;
                    }
                    if (count >= 200) break;
                }
            }
        }
        catch (Exception ex)
        {
            result.Summary["error"] = ex.Message;
            result.Findings.Add(new FindingDto
            {
                Severity = "informational",
                Code = "USB_ENUM_ERROR",
                Title = "USB history enumeration partially failed",
                Description = $"Could not fully enumerate USB history: {ex.Message}",
                Evidence = new Dictionary<string, object?> { ["error"] = ex.Message }
            });
        }

        // Deduplicate by a simple key
        var deduped = items
            .GroupBy(x => $"{x.GetValueOrDefault("source")}|{x.GetValueOrDefault("instanceId")}|{x.GetValueOrDefault("vidPid")}|{x.GetValueOrDefault("deviceClass")}")
            .Select(g => g.First())
            .ToList();

        result.Summary["deviceCount"] = deduped.Count;
        result.Summary["note"] = "USB history was collected from local registry metadata (device identifiers/descriptions). No serial-number exfiltration beyond registry-visible instance IDs; no file contents were accessed.";

        result.Findings.Add(new FindingDto
        {
            Severity = "informational",
            Code = "USB_INVENTORY",
            Title = "USB device history collected",
            Description = $"Collected metadata for {deduped.Count} USB device history entries.",
            Evidence = new Dictionary<string, object?> { ["devices"] = deduped.Take(300).ToList() }
        });

        return Task.FromResult(result);
    }

    private static string? CleanDesc(string? desc)
    {
        if (string.IsNullOrWhiteSpace(desc)) return desc;
        // Some descriptions look like "@oem12.inf,%hid.devicedesc%;HID-compliant device"
        var idx = desc.LastIndexOf(';');
        if (idx >= 0 && idx < desc.Length - 1) return desc.Substring(idx + 1).Trim();
        return desc;
    }
}
