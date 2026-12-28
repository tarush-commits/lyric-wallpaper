using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace LyricWallpaper;

/// <summary>A window filled by one of the app's own pages.</summary>
abstract class PageForm : Form
{
    public const string Host = "https://lyric-wallpaper.example/";
    WebView2 view;
    bool ready;
    /// <summary>How often the page was loaded: a new page knows nothing yet.</summary>
    public int Loads { get; private set; }

    /// <summary>The page has loaded and wants to know the current state.</summary>
    public event Action? Ready;
    /// <summary>The browser behind the page is gone and the window has to be made anew.</summary>
    public event Action? Lost;
    /// <summary>The page asked for something: a name and an optional value.</summary>
    public event Action<string, JsonElement>? Asked;

    protected PageForm(Color back)
    {
        BackColor = back;
        Controls.Add(view = Fresh());
    }

    WebView2 Fresh() => new() { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };

    /// <summary>Lets go of the page and of the browser behind it, so that both can be opened again.</summary>
    public void Empty()
    {
        ready = false;
        Controls.Remove(view);
        view.Dispose();
        Controls.Add(view = Fresh());
    }

    public async Task Open(CoreWebView2Environment env, string pages, string page)
    {
        await view.EnsureCoreWebView2Async(env);
        var core = view.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsNonClientRegionSupportEnabled = true;   // lets the app window be dragged by its picture
        core.SetVirtualHostNameToFolderMapping(new Uri(Host).Host, pages, CoreWebView2HostResourceAccessKind.DenyCors);
        core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith(Host);
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.ProcessFailed += (_, e) =>
        {
            Settings.Log($"page process failed: {e.ProcessFailedKind} {e.Reason}, code 0x{e.ExitCode:X8}, {e.ProcessDescription}, module {Path.GetFileName(e.FailureSourceModulePath ?? "")}, {Environment.WorkingSet >> 20} MB here");
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { ready = false; core.Reload(); }
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) { ready = false; Lost?.Invoke(); }
        };
        core.WebMessageReceived += (_, e) =>
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var name = doc.RootElement.GetProperty("do").GetString()!;
            if (name == "ready") { ready = true; Loads++; Ready?.Invoke(); return; }
            if (name == "error") { Settings.Log("page: " + doc.RootElement.GetProperty("value")); return; }
            Asked?.Invoke(name, doc.RootElement.TryGetProperty("value", out var v) ? v.Clone() : default);
        };
        core.Navigate(Host + page);
    }

    public bool Send(string name, object data)
    {
        if (!ready || IsDisposed) return false;
        view.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { name, data }));
        return true;
    }
}

/// <summary>The wallpaper itself: never focused, never in the taskbar.</summary>
sealed class WallpaperForm : PageForm
{
    public WallpaperForm(Rectangle screen) : base(Color.FromArgb(253, 247, 11))
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        Bounds = screen;
    }

    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams
    {
        get
        {
            var p = base.CreateParams;
            p.ExStyle |= 0x00080000 | 0x00000080 | 0x08000000;   // layered, tool window, no activate
            return p;
        }
    }
}

/// <summary>The app window. Its page reaches to all four edges and draws its own buttons; Windows still gives it the shadow, the corners and the animations.</summary>
sealed class PanelForm : PageForm
{
    public bool Quitting;

    public PanelForm(Icon icon) : base(Color.FromArgb(29, 28, 14))
    {
        Text = "Lyric Wallpaper";
        Icon = icon;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;   // sized by hand below, to match the page's own scaling
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        var edge = new Margins { Bottom = 1 };
        DwmExtendFrameIntoClientArea(Handle, ref edge);
        uint none = 0xFFFFFFFE;   // DWMWA_BORDER_COLOR: Windows 11 would draw a thin see-through line around the page
        DwmSetWindowAttribute(Handle, 34, ref none, sizeof(uint));
        Fit();
        var area = Screen.FromHandle(Handle).WorkingArea;
        Location = new(area.X + (area.Width - Width) / 2, area.Y + (area.Height - Height) / 2);
    }

    protected override void OnDpiChanged(DpiChangedEventArgs e) { base.OnDpiChanged(e); Fit(); }

    void Fit()
    {
        var area = Screen.FromHandle(Handle).WorkingArea;
        SetWindowPos(Handle, 0, 0, 0, Math.Min(1080 * DeviceDpi / 96, area.Width), Math.Min(724 * DeviceDpi / 96, area.Height), 0x0002 | 0x0004 | 0x0010 | 0x0020);   // size only, and work the frame out anew
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x0083) { m.Result = 0; return; }   // WM_NCCALCSIZE: no title bar and no border, the page has it all
        base.WndProc(ref m);
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!Quitting && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); }
        base.OnFormClosing(e);
    }

    [StructLayout(LayoutKind.Sequential)] struct Margins { public int Left, Right, Top, Bottom; }
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(nint window, int what, ref uint value, int size);
    [DllImport("dwmapi.dll")] static extern int DwmExtendFrameIntoClientArea(nint window, ref Margins edge);
    [DllImport("user32.dll")] static extern bool SetWindowPos(nint window, nint after, int x, int y, int w, int h, uint how);
}
