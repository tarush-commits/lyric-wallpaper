using System.Runtime.InteropServices;
using System.Text;

namespace LyricWallpaper;

/// <summary>
/// Puts a window between the desktop icons and the Windows wallpaper. The wallpaper setting itself
/// is never touched, so removing the window brings the old wallpaper straight back.
/// </summary>
static class Desktop
{
    const int GWL_STYLE = -16, GWL_EXSTYLE = -20;
    const long WS_CHILD = 0x40000000, WS_POPUP = 0x80000000, WS_CAPTION = 0x00C00000, WS_THICKFRAME = 0x00040000, WS_VISIBLE = 0x10000000;
    const long WS_EX_NOREDIRECTIONBITMAP = 0x00200000;
    const uint SWP_NOSIZE = 1, SWP_NOMOVE = 2, SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40;
    const uint GW_HWNDPREV = 3;

    static nint progman, icons, wallpaper;
    static bool raised;

    /// <summary>
    /// Since Windows 11 24H2 the icons and the wallpaper are both children of Progman ("raised").
    /// Before that, the wallpaper was a separate WorkerW window behind the icons.
    /// </summary>
    static bool Find()
    {
        progman = FindWindow("Progman", null);
        if (progman == 0) return false;
        raised = (GetWindowLongPtr(progman, GWL_EXSTYLE) & WS_EX_NOREDIRECTIONBITMAP) != 0;
        if (!Look())
        {
            // asks Explorer to give the wallpaper a layer of its own
            SendMessageTimeout(progman, 0x052C, 0xD, 1, 0, 1000, out _);
            for (var i = 0; i < 20 && !Look(); i++) Thread.Sleep(50);
        }
        return raised ? icons != 0 : wallpaper != 0;
    }

    static bool Look()
    {
        icons = wallpaper = 0;
        if (raised)
        {
            icons = FindWindowEx(progman, 0, "SHELLDLL_DefView", null);
            // Explorer also keeps tiny helper windows of the same class; the wallpaper is the large one
            for (nint w = 0; (w = FindWindowEx(progman, w, "WorkerW", null)) != 0;)
                if (GetWindowRect(w, out var r) && r.Right - r.Left > 400) { wallpaper = w; break; }
        }
        else
        {
            EnumWindows((top, _) =>
            {
                var view = FindWindowEx(top, 0, "SHELLDLL_DefView", null);
                if (view == 0) return true;
                icons = view;
                wallpaper = FindWindowEx(0, top, "WorkerW", null);
                return false;
            }, 0);
        }
        return icons != 0 && wallpaper != 0;
    }

    public static void Conceal(nint window) => SetLayeredWindowAttributes(window, 0, 0, 2);

    public static bool Attach(nint window, Rectangle screen)
    {
        if (!Find()) { Settings.Log($"no desktop layer: progman={progman:x} raised={raised} icons={icons:x} wallpaper={wallpaper:x}"); return false; }
        var parent = raised ? progman : wallpaper;
        SetLayeredWindowAttributes(window, 0, 255, 2);   // the raised desktop only draws layered children
        var style = GetWindowLongPtr(window, GWL_STYLE) & ~(WS_POPUP | WS_CAPTION | WS_THICKFRAME) | WS_CHILD;
        SetWindowLongPtr(window, GWL_STYLE, (nint)style);
        SetParent(window, parent);
        Place(window, screen);
        var ok = InPlace(window);
        Settings.Log($"attach ok={ok} raised={raised} progman={progman:x} icons={icons:x} wallpaper={wallpaper:x} screen={screen}");
        return ok;
    }

    static void Place(nint window, Rectangle screen)
    {
        var parent = raised ? progman : wallpaper;
        var at = new POINT { X = screen.X, Y = screen.Y };
        ScreenToClient(parent, ref at);
        SetWindowPos(window, raised ? icons : 0, at.X, at.Y, screen.Width, screen.Height, SWP_NOACTIVATE | SWP_SHOWWINDOW);
        if (raised && wallpaper != 0) SetWindowPos(wallpaper, window, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }

    static bool InPlace(nint window)
    {
        if (!IsWindow(window) || !IsWindowVisible(window) || GetAncestor(window, 1) != (raised ? progman : wallpaper)) return false;
        if (!raised) return true;
        for (var w = window; (w = GetWindow(w, GW_HWNDPREV)) != 0;)   // everything above us
        {
            if (w == wallpaper) return false;
            if (w == icons) return true;
        }
        return false;
    }

    /// <summary>Explorer can restart or reshuffle its windows. False means a new window is needed.</summary>
    public static bool Keep(nint window, Rectangle screen)
    {
        if (!IsWindow(window) || !IsWindow(raised ? progman : wallpaper)) return false;
        GetWindowRect(window, out var r);
        var moved = r.Left != screen.Left || r.Top != screen.Top || r.Right != screen.Right || r.Bottom != screen.Bottom;
        if (moved || !InPlace(window)) { Look(); Place(window, screen); }
        return InPlace(window);
    }

    /// <summary>Redraws the user's own wallpaper from their settings.</summary>
    public static void Repaint() => SystemParametersInfo(0x0014, 0, null, 0);

    /// <summary>Where the desktop icons are, in screen pixels. Empty when they are hidden.</summary>
    public static List<Rectangle> Icons()
    {
        var found = new List<Rectangle>();
        var view = icons == 0 ? 0 : FindWindowEx(icons, 0, "SysListView32", null);
        if (view == 0 || !IsWindowVisible(view)) return found;
        var id = new Guid("618736E0-3C3D-11CF-810C-00AA00389B71");   // IAccessible
        if (AccessibleObjectFromWindow(view, 0xFFFFFFFC, ref id, out var o) != 0 || o is not Accessibility.IAccessible list) return found;
        try
        {
            for (var i = 1; i <= list.accChildCount; i++)
            {
                try { list.accLocation(out var x, out var y, out var w, out var h, i); if (w > 0 && h > 0) found.Add(new(x, y, w, h)); }
                catch (Exception e) when (e is COMException or ArgumentException or NotImplementedException) { }   // some items have no place
            }
        }
        finally { Marshal.ReleaseComObject(list); }
        return found;
    }

    /// <summary>
    /// Whether Windows shows the desktop icons. Setting it uses Windows' own "Show desktop icons" command, the one in the
    /// desktop's right-click menu: no file is touched, every icon keeps its place, and Windows remembers the choice.
    /// </summary>
    public static bool IconsShown
    {
        get
        {
            var list = FindWindowEx(View(), 0, "SysListView32", null);
            return list == 0 || (GetWindowLongPtr(list, GWL_STYLE) & WS_VISIBLE) != 0;
        }
        set
        {
            var view = View();
            // the command only flips, so it is sent only when there is something to change
            if (view != 0 && FindWindowEx(view, 0, "SysListView32", null) != 0 && IconsShown != value) SendMessageTimeout(view, 0x0111, 0x7402, 0, 0, 2000, out _);
            Settings.Log($"desktop icons: asked for {(value ? "shown" : "hidden")}, now {(IconsShown ? "shown" : "hidden")}");
        }
    }

    /// <summary>The window that holds the icons, found without changing anything, so it also works while the wallpaper is off.</summary>
    static nint View()
    {
        var found = FindWindowEx(FindWindow("Progman", null), 0, "SHELLDLL_DefView", null);
        if (found == 0) EnumWindows((top, _) => (found = FindWindowEx(top, 0, "SHELLDLL_DefView", null)) == 0, 0);
        return found;
    }

    /// <summary>True when a maximised or full-screen window hides the desktop.</summary>
    public static bool Covered(Rectangle screen)
    {
        var front = GetForegroundWindow();
        if (front == 0 || IsDesktop(front) || !IsWindowVisible(front) || IsIconic(front)) return false;
        if (!GetWindowRect(front, out var r)) return false;
        var area = Rectangle.Intersect(Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom), screen);
        return area.Width >= screen.Width * 0.98 && area.Height >= screen.Height * 0.93;
    }

    public static bool PointerOnDesktop(out Point at)
    {
        GetCursorPos(out var p);
        at = new Point(p.X, p.Y);
        return IsDesktop(WindowFromPoint(p));
    }

    public static bool IsDesktopAt(int x, int y) => IsDesktop(WindowFromPoint(new POINT { X = x, Y = y }));

    static bool IsDesktop(nint window)
    {
        var name = new StringBuilder(64);
        GetClassName(window, name, 64);
        return name.ToString() is "SysListView32" or "SHELLDLL_DefView" or "WorkerW" or "Progman";
    }

    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
    delegate bool EnumProc(nint window, nint data);

    [DllImport("oleacc")] static extern int AccessibleObjectFromWindow(nint window, uint what, ref Guid kind, [MarshalAs(UnmanagedType.IUnknown)] out object? found);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern nint FindWindow(string? cls, string? title);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern nint FindWindowEx(nint parent, nint after, string? cls, string? title);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc proc, nint data);
    [DllImport("user32")] static extern nint SendMessageTimeout(nint w, uint msg, nint wp, nint lp, uint flags, uint ms, out nint result);
    [DllImport("user32")] static extern nint GetWindowLongPtr(nint w, int index);
    [DllImport("user32")] static extern nint SetWindowLongPtr(nint w, int index, nint value);
    [DllImport("user32")] static extern nint SetParent(nint child, nint parent);
    [DllImport("user32")] static extern nint GetAncestor(nint w, uint flags);
    [DllImport("user32")] static extern nint GetWindow(nint w, uint cmd);
    [DllImport("user32")] static extern bool SetWindowPos(nint w, nint after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32")] static extern bool SetLayeredWindowAttributes(nint w, uint key, byte alpha, uint flags);
    [DllImport("user32")] static extern bool ScreenToClient(nint w, ref POINT p);
    [DllImport("user32")] static extern bool GetWindowRect(nint w, out RECT r);
    [DllImport("user32")] static extern bool IsWindow(nint w);
    [DllImport("user32")] static extern bool IsWindowVisible(nint w);
    [DllImport("user32")] static extern bool IsIconic(nint w);
    [DllImport("user32")] static extern nint GetForegroundWindow();
    [DllImport("user32")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32")] static extern nint WindowFromPoint(POINT p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(nint w, StringBuilder name, int max);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool SystemParametersInfo(uint action, uint param, string? value, uint flags);
}
