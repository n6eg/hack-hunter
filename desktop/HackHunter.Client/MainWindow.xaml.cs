using System.Collections.ObjectModel;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Media;
using HackHunter.Client.Models;
using HackHunter.Client.Services;

namespace HackHunter.Client;

public partial class MainWindow : Window
{
    private readonly ObservableCollection<ModuleRow> _moduleRows = new();
    private ApiClient? _api;
    private DeviceInfo? _deviceInfo;
    private string _deviceSessionId = Guid.NewGuid().ToString("N");
    private string? _activeScanId;
    private string? _localReportDir;
    private bool _scanRunning;

    public MainWindow()
    {
        InitializeComponent();
        ModulesList.ItemsSource = _moduleRows;
        Loaded += MainWindow_Loaded;
    }

    private void MainWindow_Loaded(object sender, RoutedEventArgs e)
    {
        try
        {
            _deviceInfo = SystemInfoCollector.Collect();
            AgentVersionText.Text = $"v{_deviceInfo.AgentVersion ?? "1.0.0"}";
            InfoHostname.Text = _deviceInfo.Hostname ?? "-";
            InfoUser.Text = _deviceInfo.Username ?? "-";
            InfoOs.Text = $"{_deviceInfo.OsVersion} ({_deviceInfo.Architecture})";
            InfoCpu.Text = _deviceInfo.Cpu ?? "-";
            InfoHardware.Text = $"{_deviceInfo.RamGb?.ToString("0.##") ?? "?"} GB RAM  |  {_deviceInfo.Gpu ?? "GPU unknown"}";
            InfoIp.Text = _deviceInfo.IpLocal ?? "-";
            AppendLog("تم جمع معلومات الجهاز محلياً.");
            AppendLog("جاهز. أدخل عنوان الخادم ومفتاح الترخيص، ثم وافق وابدأ الفحص.");
        }
        catch (Exception ex)
        {
            AppendLog($"[تنبيه] تعذر جمع بعض معلومات الجهاز: {ex.Message}");
        }

        ResetModules();
    }

    private void ResetModules()
    {
        _moduleRows.Clear();
        var defs = new (string key, string label)[]
        {
            ("system_info","معلومات النظام"),
            ("processes","تحليل العمليات"),
            ("startup","تحليل التشغيل التلقائي"),
            ("services","تحليل الخدمات"),
            ("scheduled_tasks","المهام المجدولة"),
            ("file_integrity","فحص سلامة الملفات"),
            ("fivem_forensics","فحص FiveM"),
            ("recent_activity","النشاط الأخير"),
            ("usb_history","سجل USB"),
        };
        foreach (var d in defs)
            _moduleRows.Add(new ModuleRow { Key = d.key, Label = d.label, Status = "بانتظار", StatusColor = MakeBrush("#77777F"), Detail = "بانتظار", FindingsText = "" });
        ModuleSummaryText.Text = $"0 / {_moduleRows.Count} مكتمل";
        ScanProgressBar.Value = 0;
        ProgressPercentText.Text = "0%";
        CurrentModuleText.Text = "بانتظار بدء الفحص.";
    }

    private static SolidColorBrush MakeBrush(string hex) => (SolidColorBrush)new BrushConverter().ConvertFromString(hex)!;

    private void AppendLog(string message)
    {
        if (!Dispatcher.CheckAccess()) { Dispatcher.Invoke(() => AppendLog(message)); return; }
        LogBox.AppendText(message + Environment.NewLine);
        LogBox.ScrollToEnd();
    }

    private void SetStatus(string text, string colorHex)
    {
        StatusText.Text = text;
        StatusDot.Fill = MakeBrush(colorHex);
    }

    private void ShowConnectionError(string? message)
    {
        if (string.IsNullOrWhiteSpace(message))
        {
            ConnectionErrorText.Visibility = Visibility.Collapsed;
            ConnectionErrorText.Text = "";
        }
        else
        {
            ConnectionErrorText.Visibility = Visibility.Visible;
            ConnectionErrorText.Text = message;
        }
    }

    private async void ConnectButton_Click(object sender, RoutedEventArgs e)
    {
        ShowConnectionError(null);
        var baseUrl = ServerUrlBox.Text.Trim().TrimEnd('/');
        var license = LicenseKeyBox.Text.Trim().ToUpperInvariant();

        if (string.IsNullOrWhiteSpace(baseUrl) || !Uri.TryCreate(baseUrl, UriKind.Absolute, out _))
        {
            ShowConnectionError("أدخل عنوان خادم صحيح (مثال: http://localhost:4000).");
            return;
        }
        if (string.IsNullOrWhiteSpace(license) || license.Length < 8)
        {
            ShowConnectionError("أدخل مفتاح الترخيص المقدم من الإدارة.");
            return;
        }

        ConnectButton.IsEnabled = false;
        try
        {
            using var http = new System.Net.Http.HttpClient { Timeout = TimeSpan.FromSeconds(10) };
            var res = await http.GetAsync($"{baseUrl}/api/health");
            if (!res.IsSuccessStatusCode)
            {
                ShowConnectionError($"الخادم رد برمز {(int)res.StatusCode}. تأكد من العنوان.");
                SetStatus("خطأ من الخادم", "#FF8A4C");
                return;
            }

            _api = new ApiClient(baseUrl);
            // Store normalized license
            LicenseKeyBox.Text = license;
            SetStatus("الخادم متصل", "#3DD68C");
            AppendLog($"تم الاتصال بالخادم: {baseUrl}");
            AppendLog("سيتم التحقق من المفتاح عند بدء الفحص (بعد الموافقة).");
            UpdateStartButtonState();
        }
        catch (Exception ex)
        {
            ShowConnectionError($"تعذر الاتصال بالخادم: {ex.Message}");
            SetStatus("فشل الاتصال", "#E53935");
        }
        finally
        {
            ConnectButton.IsEnabled = true;
        }
    }

    private void DisconnectButton_Click(object sender, RoutedEventArgs e)
    {
        if (_scanRunning)
        {
            MessageBox.Show("يوجد فحص قيد التنفيذ حالياً. يرجى الانتظار حتى يكتمل.", "فحص قيد التنفيذ", MessageBoxButton.OK, MessageBoxImage.Information);
            return;
        }
        _api = null;
        _activeScanId = null;
        _deviceSessionId = Guid.NewGuid().ToString("N");
        ScanIdText.Text = "-";
        ScanUserText.Text = "-";
        SessionText.Text = "-";
        LocalReportText.Text = "سيتم إنشاء تقرير محلي عند اكتمال الفحص.";
        OpenReportFolderButton.IsEnabled = false;
        _localReportDir = null;
        ShowConnectionError(null);
        SetStatus("غير متصل", "#77777F");
        ResetModules();
        AppendLog("تمت إعادة الضبط.");
        UpdateStartButtonState();
    }

    private void ConsentCheckBox_Changed(object sender, RoutedEventArgs e)
    {
        UpdateStartButtonState();
    }

    private void UpdateStartButtonState()
    {
        bool hasServer = _api != null;
        bool hasKey = !string.IsNullOrWhiteSpace(LicenseKeyBox.Text);
        bool consent = ConsentCheckBox.IsChecked == true;
        StartScanButton.IsEnabled = hasServer && hasKey && consent && !_scanRunning;
    }

    private async void StartScanButton_Click(object sender, RoutedEventArgs e)
    {
        if (_api == null)
        {
            ShowConnectionError("تحقق من الاتصال بالخادم أولاً.");
            return;
        }
        if (ConsentCheckBox.IsChecked != true)
        {
            ShowConnectionError("الموافقة مطلوبة قبل بدء الفحص.");
            return;
        }

        var license = LicenseKeyBox.Text.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(license))
        {
            ShowConnectionError("مفتاح الترخيص مطلوب.");
            return;
        }

        ShowConnectionError(null);
        _scanRunning = true;
        UpdateStartButtonState();
        ConnectButton.IsEnabled = false;
        DisconnectButton.IsEnabled = false;
        LicenseKeyBox.IsEnabled = false;
        ServerUrlBox.IsEnabled = false;
        ConsentCheckBox.IsEnabled = false;
        OpenReportFolderButton.IsEnabled = false;
        ResetModules();

        var startedUtc = DateTime.UtcNow;
        try
        {
            SetStatus("جاري التفعيل...", "#F5C451");
            AppendLog("جاري التحقق من مفتاح الترخيص...");
            _deviceInfo = SystemInfoCollector.Collect();

            var activation = await _api.ActivateAsync(new ActivateRequest(
                LicenseKey: license,
                DeviceSessionId: _deviceSessionId,
                Consent: true,
                ConsentTextVersion: "v1",
                DeviceInfo: _deviceInfo
            ));

            _activeScanId = activation.Scan.Id;
            ScanIdText.Text = activation.Scan.Id;
            ScanUserText.Text = $"{activation.Scan.DiscordUsername} ({activation.Scan.DiscordUserId})";
            SessionText.Text = _deviceSessionId.Substring(0, 8) + "...";
            SetStatus(activation.Resumed ? "استئناف الفحص" : "الفحص نشط", "#5AA2FF");
            AppendLog($"تم التحقق من المفتاح. رقم الفحص: {activation.Scan.Id}");
            AppendLog($"مستخدم ديسكورد المستهدف: {activation.Scan.DiscordUsername} ({activation.Scan.DiscordUserId})");
            AppendLog(activation.Resumed ? "تم استئناف جلسة فحص موجودة لهذا الجهاز." : "تم تفعيل جلسة فحص جديدة.");

            var orchestrator = new ScanOrchestrator(_api);
            orchestrator.Progress += (_, p) => Dispatcher.Invoke(() => OnProgress(p));
            orchestrator.Log += (_, msg) => AppendLog(msg);

            await _api.PostEventAsync("info", "client", "بدأ برنامج الفحص على الجهاز.", new { agentVersion = _deviceInfo.AgentVersion, hostname = _deviceInfo.Hostname });

            var results = await orchestrator.RunAsync(CancellationToken.None);

            AppendLog("جاري إنهاء الفحص...");
            await _api.CompleteScanAsync(_deviceInfo);

            var completedUtc = DateTime.UtcNow;
            var reportPayload = new
            {
                scan = activation.Scan,
                device = _deviceInfo,
                startedUtc,
                completedUtc,
                durationSeconds = (int)Math.Max(0, (completedUtc - startedUtc).TotalSeconds),
                modules = results.Select(r => new { r.ModuleKey, r.Status, r.Summary, findings = r.Findings, findingsCount = r.Findings.Count }).ToList(),
                disclaimer = "This report was generated with explicit device-owner consent. It contains technical metadata and forensic indicators only. No single indicator is sufficient to determine wrongdoing."
            };

            var jsonPath = LocalReportWriter.WriteJsonReport(activation.Scan.Id, reportPayload);
            var htmlPath = LocalReportWriter.WriteHtmlReport(activation.Scan.Id, activation.Scan, _deviceInfo, results, startedUtc, completedUtc);
            _localReportDir = Path.GetDirectoryName(jsonPath);
            OpenReportFolderButton.IsEnabled = true;
            LocalReportText.Text = $"تم حفظ التقرير المحلي:\n{htmlPath}";

            ScanProgressBar.Value = 100;
            ProgressPercentText.Text = "100%";
            CurrentModuleText.Text = "اكتمل الفحص. تم رفع النتائج وإنشاء التقرير المحلي.";
            SetStatus("مكتمل", "#3DD68C");
            AppendLog($"اكتمل الفحص بنجاح. التقرير المحلي: {htmlPath}");
            AppendLog("يمكنك إغلاق النافذة. يمكن للإدارة عرض التقرير الكامل من لوحة التحكم.");
            MessageBox.Show("اكتمل الفحص بنجاح. تم رفع التقرير إلى الخادم وحفظ نسخة محلية.", "Hack Hunter", MessageBoxButton.OK, MessageBoxImage.Information);
        }
        catch (Exception ex)
        {
            SetStatus("خطأ", "#E53935");
            AppendLog($"[ERROR] {ex.Message}");
            ShowConnectionError(ex.Message);
            if (_api != null && !string.IsNullOrWhiteSpace(_activeScanId))
            {
                try { await _api.PostEventAsync("warn", "client", $"Client error: {ex.Message}"); } catch { }
                try { await _api.FailScanAsync(ex.Message); } catch { }
            }
            MessageBox.Show($"فشل الفحص: {ex.Message}", "Hack Hunter", MessageBoxButton.OK, MessageBoxImage.Error);
        }
        finally
        {
            _scanRunning = false;
            ConnectButton.IsEnabled = true;
            DisconnectButton.IsEnabled = true;
            LicenseKeyBox.IsEnabled = true;
            ServerUrlBox.IsEnabled = true;
            ConsentCheckBox.IsEnabled = true;
            UpdateStartButtonState();
        }
    }

    private void OnProgress(ScanProgressEventArgs p)
    {
        CurrentModuleText.Text = p.Message ?? $"{p.ModuleLabel}...";
        ScanProgressBar.Value = p.Percent;
        ProgressPercentText.Text = $"{p.Percent}%";

        var row = _moduleRows.FirstOrDefault(r => r.Key == p.ModuleKey);
        if (row != null)
        {
            switch (p.State)
            {
                case "starting":
                    row.Status = "قيد التنفيذ";
                    row.StatusColor = MakeBrush("#5AA2FF");
                    row.Detail = "جارٍ جمع البيانات...";
                    break;
                case "done":
                    row.Status = "مكتمل";
                    row.StatusColor = MakeBrush("#3DD68C");
                    row.Detail = "مكتمل";
                    if (p.FindingsCount > 0) row.FindingsText = $"{p.FindingsCount} مؤشر";
                    break;
                case "error":
                    row.Status = "خطأ";
                    row.StatusColor = MakeBrush("#FF6B68");
                    row.Detail = "خطأ";
                    if (p.FindingsCount > 0) row.FindingsText = $"{p.FindingsCount} مؤشر";
                    break;
            }
        }

        // Mark previous modules as done if we moved forward
        if (p.State == "starting")
        {
            foreach (var r in _moduleRows)
            {
                if (r.Key == p.ModuleKey) break;
                if (r.Status == "بانتظار") { r.Status = "مكتمل"; r.StatusColor = MakeBrush("#3DD68C"); r.Detail = "مكتمل"; }
            }
        }

        int done = _moduleRows.Count(r => r.Status == "مكتمل" || r.Status == "خطأ" || r.Status == "تم التخطي");
        ModuleSummaryText.Text = $"{done} / {_moduleRows.Count} مكتمل";
        ModulesList.Items.Refresh();
    }

    private void OpenReportFolderButton_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            var dir = _localReportDir;
            if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir))
            {
                // default
                dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HackHunter", "Reports");
                Directory.CreateDirectory(dir);
            }
            Process.Start(new ProcessStartInfo { FileName = dir, UseShellExecute = true });
        }
        catch (Exception ex)
        {
            MessageBox.Show($"تعذر فتح المجلد: {ex.Message}", "Hack Hunter", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
    }

    private void CopyLogButton_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            Clipboard.SetText(LogBox.Text);
            AppendLog("[معلومة] تم نسخ السجل.");
        }
        catch (Exception ex)
        {
            AppendLog($"[تنبيه] تعذر نسخ السجل: {ex.Message}");
        }
    }
}

public class ModuleRow
{
    public string Key { get; set; } = "";
    public string Label { get; set; } = "";
    public string Status { get; set; } = "بانتظار";
    public SolidColorBrush StatusColor { get; set; } = Brushes.Gray;
    public string Detail { get; set; } = "";
    public string FindingsText { get; set; } = "";
}
