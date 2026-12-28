using System.Runtime.InteropServices;

namespace LyricWallpaper;

/// <summary>
/// The left mouse button on the desktop. A click on something the wallpaper offers goes to the wallpaper alone;
/// every other click reaches the desktop as always, and the wallpaper only hears about it.
/// Nothing is looked at outside the desktop, and no other button or key is.
/// </summary>
sealed class Hand
{
    /// <summary>What can be touched, and the icons, which always come first. In screen pixels.</summary>
    public volatile Rectangle[] Zones = [], Icons = [];
    /// <summary>"down" or "up". Raised on the hook's own thread.</summary>
    public event Action<string, Point>? Moved;
    /// <summary>How far the wheel was turned, away from the user as positive. Only while Wheel is on.</summary>
    public event Action<int, Point>? Turned;
    /// <summary>Sonoverse is open and zooms with the wheel, which does nothing on a bare desktop otherwise.</summary>
    public volatile bool Wheel;
    public bool Holding { get; private set; }

    const int WH_MOUSE_LL = 14, WM_LBUTTONDOWN = 0x0201, WM_LBUTTONUP = 0x0202, WM_MOUSEWHEEL = 0x020A, WM_QUIT = 0x0012;
    readonly Proc proc;   // kept here so it is never collected while Windows calls it
    uint thread;

    public Hand() => proc = Seen;

    public void Start()
    {
        if (thread != 0) return;
        using var up = new ManualResetEventSlim();
        // a thread of its own, so a busy moment in the app can never slow the pointer
        new Thread(() =>
        {
            thread = GetCurrentThreadId();
            PeekMessage(out _, 0, 0, 0, 0);   // gives the thread its message queue
            var hook = SetWindowsHookEx(WH_MOUSE_LL, proc, GetModuleHandle(null), 0);
            if (hook == 0) Settings.Log($"mouse: no hook, {Marshal.GetLastWin32Error()}");
            up.Set();
            while (GetMessage(out var m, 0, 0, 0) > 0) DispatchMessage(ref m);
            if (hook != 0) UnhookWindowsHookEx(hook);
        }) { IsBackground = true, Priority = ThreadPriority.AboveNormal, Name = "hand" }.Start();
        up.Wait(2000);
    }

    public void Stop()
    {
        if (thread == 0) return;
        PostThreadMessage(thread, WM_QUIT, 0, 0);
        thread = 0;
        Holding = false;
    }

    nint Seen(int code, nint what, nint data)
    {
        if (code == 0 && what is WM_LBUTTONDOWN or WM_LBUTTONUP)
        {
            var at = Marshal.PtrToStructure<Point>(data);   // the structure starts with the position
            if (what == WM_LBUTTONUP && Holding)
            {
                Holding = false;
                Moved?.Invoke("up", at);
                return 1;
            }
            if (what == WM_LBUTTONDOWN && Desktop.IsDesktopAt(at.X, at.Y) && !Icons.Any(i => i.Contains(at)))
            {
                var ours = Zones.Any(z => z.Contains(at));
                Holding = ours;
                Moved?.Invoke("down", at);
                if (ours) return 1;
            }
        }
        if (code == 0 && what == WM_MOUSEWHEEL && Wheel && (GetAsyncKeyState(0x11) & 0x8000) == 0)   // with Ctrl it sizes the icons, as ever
        {
            var at = Marshal.PtrToStructure<Point>(data);
            if (Desktop.IsDesktopAt(at.X, at.Y)) { Turned?.Invoke((short)(Marshal.ReadInt32(data, 8) >> 16), at); return 1; }
        }
        return CallNextHookEx(0, code, what, data);
    }

    delegate nint Proc(int code, nint what, nint data);
    [StructLayout(LayoutKind.Sequential)] struct MSG { public nint Window; public uint Message; public nint W, L; public uint Time; public int X, Y; public uint Extra; }
    [DllImport("user32", SetLastError = true)] static extern nint SetWindowsHookEx(int kind, Proc proc, nint module, uint thread);
    [DllImport("user32")] static extern bool UnhookWindowsHookEx(nint hook);
    [DllImport("user32")] static extern nint CallNextHookEx(nint hook, int code, nint what, nint data);
    [DllImport("user32")] static extern int GetMessage(out MSG m, nint window, uint from, uint to);
    [DllImport("user32")] static extern bool PeekMessage(out MSG m, nint window, uint from, uint to, uint remove);
    [DllImport("user32")] static extern nint DispatchMessage(ref MSG m);
    [DllImport("user32")] static extern bool PostThreadMessage(uint thread, uint message, nint w, nint l);
    [DllImport("user32")] static extern short GetAsyncKeyState(int key);
    [DllImport("kernel32")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern nint GetModuleHandle(string? name);
}
