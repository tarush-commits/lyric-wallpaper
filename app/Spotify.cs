using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Windows.Automation;
using Microsoft.Win32;

namespace LyricWallpaper;

/// <summary>
/// Starts a song in Spotify's web player, the way a hand would: its page opens in Brave, and the play button of that
/// very song is pressed. The page has to count as visible while it loads, so it lies on top, clear as glass and
/// open to clicks, for those few seconds. Only windows that this opened are ever touched.
/// </summary>
sealed class Spotify(Player player)
{
    const string Site = "https://open.spotify.com/";
    bool busy;
    nint stays;   // the last window that was left open, because the sound comes from it

    /// <summary>True once the song is heard, from its beginning. "same" tells whether a title and an artist are that song.</summary>
    public async Task<bool> Play(string title, string artist, Func<string, string, bool> same)
    {
        if (busy) return false;
        busy = true;
        var from = DateTime.Now;
        bool On() => player.Song is { } s && same(s.Title, s.Artist) && player.Clock.playing;
        async Task<bool> Heard(double seconds, Glass? window = null)
        {
            for (var until = DateTime.Now.AddSeconds(seconds); DateTime.Now < until; await Task.Delay(100))
            {
                if (On()) return true;
                if (window != null) await Task.Run(window.Catch);   // pressing its button makes Brave take the keyboard again
            }
            return false;
        }
        try
        {
            if (player.Song is { } now && same(now.Title, now.Artist) && await player.Restart() && await Heard(4)) return true;
            if (Brave() is not { } brave) { Settings.Log("spotify: Brave isn't installed"); return false; }
            var search = $"{Site}search/{Uri.EscapeDataString($"{Regex.Replace(title, @"\s*[(\[](feat|ft|with|from)\b[^)\]]*[)\]]", "", RegexOptions.IgnoreCase)} {artist.Split(',')[0]}")}/tracks";
            using var window = new Glass();
            var pressed = await Task.Run(() => Press(brave, search, same, window));
            var heard = pressed && await Heard(15, window);
            if (window.Page != 0) await Task.Run(() => Leave(window, heard));
            Settings.Log($"spotify: {title}, {(heard ? "playing" : pressed ? "pressed, but not heard" : "not found")} after {(DateTime.Now - from).TotalSeconds:0.0} s");
            return heard;
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException or ElementNotAvailableException or COMException or TimeoutException) { Settings.Log("spotify: " + e.Message); return false; }
        finally { busy = false; }
    }

    /// <summary>Where Brave is, since that is where the music plays.</summary>
    public static string? Brave()
    {
        const string place = @"Software\Microsoft\Windows\CurrentVersion\App Paths\brave.exe";
        using var key = Registry.CurrentUser.OpenSubKey(place) ?? Registry.LocalMachine.OpenSubKey(place);
        return key?.GetValue(null) is string file && File.Exists(file) ? file : null;
    }

    static bool Press(string brave, string search, Func<string, string, bool> same, Glass window)
    {
        var start = new ProcessStartInfo(brave) { UseShellExecute = false };
        start.ArgumentList.Add("--app=" + search);
        Process.Start(start)?.Dispose();
        AutomationElement? page = null;
        long until = Environment.TickCount64 + 26000, look = 0;
        while (Environment.TickCount64 < until)
        {
            window.Catch();
            if (Environment.TickCount64 < look) { Thread.Sleep(25); continue; }
            look = Environment.TickCount64 + 300;
            try
            {
                if (page == null)
                {
                    foreach (var h in window.All) if (PageOf(h) is { } found) { page = found; window.Keep(h); break; }
                    continue;
                }
                foreach (var button in Buttons(page))
                {
                    if (!Regex.IsMatch(button.Current.Name, "^Play .+ by ") || !Names(button.Current.Name[5..], same)) continue;
                    ((InvokePattern)button.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
                    return true;
                }
            }
            catch (Exception e) when (e is ElementNotAvailableException or COMException or InvalidOperationException) { page = null; }   // the page is still building itself
        }
        return false;
    }

    /// <summary>"Title by Artist", where the title may have a "by" of its own.</summary>
    static bool Names(string name, Func<string, string, bool> same)
    {
        for (var i = name.IndexOf(" by ", StringComparison.Ordinal); i > 0; i = name.IndexOf(" by ", i + 1, StringComparison.Ordinal))
            if (same(name[..i], name[(i + 4)..])) return true;
        return false;
    }

    /// <summary>Spotify's page in a window without tabs, which only a window opened here is.</summary>
    static AutomationElement? PageOf(nint window)
    {
        var all = AutomationElement.FromHandle(window);
        if (all.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Document)) is not { } page) return null;
        if (!page.TryGetCurrentPattern(ValuePattern.Pattern, out var value) || !((ValuePattern)value).Current.Value.StartsWith(Site)) return null;
        return all.FindFirst(TreeScope.Descendants, new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem), new PropertyCondition(AutomationElement.ClassNameProperty, "Tab"))) == null ? page : null;
    }

    static IEnumerable<AutomationElement> Buttons(AutomationElement page) =>
        page.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button)).Cast<AutomationElement>();

    /// <summary>When another tab makes the sound, or nothing came of it, the window has done its work. Otherwise it is the player and stays, minimised.</summary>
    void Leave(Glass window, bool heard)
    {
        var h = window.Page;
        bool remote;
        try { remote = PageOf(h) is { } page && (!heard || Buttons(page).Any(b => b.Current.Name.StartsWith("Playing on "))); }
        catch (Exception e) when (e is ElementNotAvailableException or COMException or InvalidOperationException) { remote = false; }
        if (remote) { window.Shut(h); return; }
        window.Minimise();
        // the player before this one is silent now
        try { if (heard && stays != 0 && stays != h && PageOf(stays) != null) window.Shut(stays); }
        catch (Exception e) when (e is ElementNotAvailableException or COMException or InvalidOperationException or ArgumentException) { }
        stays = h;
    }

    /// <summary>The windows that Brave opens from now on, see-through until it is known which one is ours.</summary>
    sealed class Glass : IDisposable
    {
        readonly HashSet<nint> before = [.. Windows()];
        readonly List<nint> clear = [];
        readonly nint front = GetForegroundWindow();
        public nint Page { get; private set; }
        public nint[] All => [.. clear];

        public void Catch()
        {
            foreach (var h in clear) GiveBack(h);   // Brave may take the keyboard a while after its window is there
            if (Page != 0) return;
            foreach (var h in Windows().Where(before.Add))
            {
                SetWindowLongPtrW(h, STYLE, GetWindowLongPtrW(h, STYLE) | LAYERED | THROUGH);
                SetLayeredWindowAttributes(h, 0, 1, 2);
                SetWindowPos(h, -1, 0, 0, 0, 0, 0x13);   // on top, without moving it or giving it the keyboard
                clear.Add(h);
                GiveBack(h);
            }
        }

        public void Keep(nint ours)
        {
            Page = ours;
            foreach (var h in clear.Where(h => h != ours).ToArray()) Restore(h);
            GiveBack(ours);
        }

        /// <summary>Returns the keyboard to the window that had it, if this one took it. Windows allows that only to who shares its input.</summary>
        void GiveBack(nint from)
        {
            if (front == 0 || front == from || GetAncestor(GetForegroundWindow(), 2) != from) return;   // its page is a window inside it
            uint me = GetCurrentThreadId(), its = GetWindowThreadProcessId(from, out _);
            var joined = AttachThreadInput(me, its, true);
            SetForegroundWindow(front);
            if (joined) AttachThreadInput(me, its, false);
        }

        public void Shut(nint h) { clear.Remove(h); PostMessageW(h, 0x10, 0, 0); }

        public void Minimise() { if (Page == 0) return; ShowWindow(Page, 7); GiveBack(Page); Restore(Page); }

        void Restore(nint h)
        {
            if (!clear.Remove(h)) return;
            SetWindowPos(h, -2, 0, 0, 0, 0, 0x13);
            SetLayeredWindowAttributes(h, 0, 255, 2);
            SetWindowLongPtrW(h, STYLE, GetWindowLongPtrW(h, STYLE) & ~(LAYERED | THROUGH));
        }

        public void Dispose() { foreach (var h in clear.ToArray()) { if (h == Page) ShowWindow(h, 7); GiveBack(h); Restore(h); } }

        static List<nint> Windows()
        {
            var list = new List<nint>();
            var name = new char[64];
            EnumWindows((h, _) =>
            {
                if (IsWindowVisible(h) && GetWindowTextLengthW(h) > 0 && new string(name, 0, GetClassNameW(h, name, name.Length)) == "Chrome_WidgetWin_1" && IsBrave(h)) list.Add(h);
                return true;
            }, 0);
            return list;
        }

        /// <summary>Other programs are built on the same browser and have windows of the same kind.</summary>
        static bool IsBrave(nint h)
        {
            GetWindowThreadProcessId(h, out var id);
            try { using var p = Process.GetProcessById((int)id); return p.ProcessName.Equals("brave", StringComparison.OrdinalIgnoreCase); }
            catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return false; }
        }
    }

    const int STYLE = -20;
    const nint LAYERED = 0x80000, THROUGH = 0x20;
    delegate bool Each(nint window, nint extra);
    [DllImport("user32")] static extern bool EnumWindows(Each each, nint extra);
    [DllImport("user32")] static extern bool IsWindowVisible(nint window);
    [DllImport("user32")] static extern int GetWindowTextLengthW(nint window);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassNameW(nint window, [Out] char[] name, int room);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(nint window, out uint process);
    [DllImport("user32")] static extern nint GetForegroundWindow();
    [DllImport("user32")] static extern bool SetForegroundWindow(nint window);
    [DllImport("user32")] static extern nint GetWindowLongPtrW(nint window, int what);
    [DllImport("user32")] static extern nint SetWindowLongPtrW(nint window, int what, nint value);
    [DllImport("user32")] static extern bool SetLayeredWindowAttributes(nint window, uint key, byte alpha, uint how);
    [DllImport("user32")] static extern bool SetWindowPos(nint window, nint after, int x, int y, int w, int h, uint how);
    [DllImport("user32")] static extern bool ShowWindow(nint window, int how);
    [DllImport("user32")] static extern bool PostMessageW(nint window, uint what, nint a, nint b);
    [DllImport("user32")] static extern nint GetAncestor(nint window, uint which);
    [DllImport("user32")] static extern bool AttachThreadInput(uint thread, uint to, bool join);
    [DllImport("kernel32")] static extern uint GetCurrentThreadId();
}
