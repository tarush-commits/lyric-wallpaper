using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using Timer = System.Windows.Forms.Timer;

namespace LyricWallpaper;

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        using var show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\LyricWallpaper.Show", out var first);
        if (!first) { show.Set(); return; }   // already running: bring its window up instead

        ApplicationConfiguration.Initialize();
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, e) => Settings.Log("error: " + e.Exception);
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Settings.Log("fatal: " + e.ExceptionObject);
        Application.Run(new App(show, args.Contains("--quiet")));
    }
}

sealed class App : ApplicationContext
{
    readonly Settings settings = Settings.Load();
    readonly Player player = new();
    readonly Worlds worlds;
    readonly Divinity divinity;
    readonly Sonoverse sonoverse;
    readonly Sound sound = new();
    readonly Hand hand = new();
    readonly Icon icon = new(typeof(App).Assembly.GetManifestResourceStream("icon.ico")!);
    readonly NotifyIcon tray;
    readonly ToolStripMenuItem power = new(), sono = new("Open Sonoverse");
    readonly PanelForm panel;
    readonly Timer pointer = new() { Interval = 16 }, watch = new() { Interval = 2000 };
    CoreWebView2Environment? env;
    string pages = "";
    WallpaperForm? wallpaper;
    string? problem;
    JsonElement? reel;   // the scenes of the song on stage, as the wallpaper worked them out
    bool busy, covered, explained, away;
    bool sonoOpen, sonoWanted, sonoByHand, drifted;   // Sonoverse is open; it was asked for before the wallpaper was ready; the user has it in hand; it came once in this silence
    FindForm? find;
    string desk = "";
    Point last;

    static Rectangle Screen => System.Windows.Forms.Screen.PrimaryScreen!.Bounds;

    public App(EventWaitHandle show, bool quiet)
    {
        power.Click += async (_, _) => await Switch(!settings.On);
        var menu = new ContextMenuStrip();
        sono.Click += async (_, _) => await OpenSonoverse();
        menu.Items.Add(power);
        menu.Items.Add(sono);
        menu.Items.Add("Open Lyric Wallpaper", null, (_, _) => ShowPanel());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Quit", null, (_, _) => Quit());
        tray = new() { Icon = icon, Text = "Lyric Wallpaper", ContextMenuStrip = menu, Visible = true };
        tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) ShowPanel(); };

        panel = new(icon);
        _ = panel.Handle;   // gives this thread a window to be called back on
        panel.Ready += Tell;
        panel.Activated += (_, _) => Tell();   // the icons may have been switched in Windows' own menu meanwhile
        panel.Asked += async (name, value) => await Panel(name, value);
        panel.VisibleChanged += (_, _) =>
        {
            if (panel.Visible || explained || !settings.On || panel.Quitting) return;
            explained = true;
            tray.ShowBalloonTip(4000, "Your wallpaper is still on", "Turn it off here, next to the clock.", ToolTipIcon.None);
        };
        worlds = new(player);
        divinity = new(settings, player, worlds);
        sonoverse = new(player, worlds);
        sonoverse.Changed += () => { SendSonoverse(); Tell(); };
        divinity.Changed += () => { SendSong(); SendSonoverse(); Tell(); };
        player.SongChanged += () => { worlds.Follow(); SendSong(); SendSonoverse(); Tell(); };
        worlds.Changed += () => { SendSong(); Tell(); };
        player.ClockChanged += () => { wallpaper?.Send("clock", player.Clock); Listen(); if (player.Clock.playing != wasPlaying) { wasPlaying = player.Clock.playing; SendSonoverse(); if (wasPlaying && sonoOpen && !sonoByHand) wallpaper?.Send("sono", "wake"); } Tell(); };
        // sound and clicks arrive on threads of their own
        sound.Heard += (bass, high, kick) => OnPage(() => wallpaper?.Send("sound", new { b = bass, h = high, k = kick }));
        hand.Moved += (what, at) => OnPage(() => Touch(what, at));
        hand.Turned += (by, at) => OnPage(() => { var s = Screen; wallpaper?.Send("wheel", new { by, x = (at.X - s.X) / (double)s.Width, y = (at.Y - s.Y) / (double)s.Height }); });
        pointer.Tick += (_, _) => FollowPointer();
        watch.Tick += async (_, _) => await Watch();
        ThreadPool.RegisterWaitForSingleObject(show, (_, _) => panel.BeginInvoke(ShowPanel), null, -1, false);
        SystemEvents.SessionEnding += (_, _) => { tray.Visible = false; };
        panel.BeginInvoke(async () => await Start(quiet));
    }

    void OnPage(Action what) { if (!panel.IsDisposed) panel.BeginInvoke(what); }

    /// <summary>Listens only while there is music to follow and a wallpaper to see.</summary>
    void Listen() => sound.On = wallpaper != null && !covered && player.Clock.playing;

    async Task Start(bool quiet)
    {
        Tell();
        if (!quiet) panel.Show();
        try
        {
            pages = await Task.Run(Settings.UnpackPages);
            env = await Browser();
            Settings.Log($"start {Application.ProductVersion}, Windows {Environment.OSVersion.Version}, WebView2 {env.BrowserVersionString}");
            await panel.Open(env, pages, "panel.html");
        }
        catch (Exception e)
        {
            Settings.Log("start failed: " + e);
            MessageBox.Show("Lyric Wallpaper couldn't start its display.\n\n" + e.Message, "Lyric Wallpaper");
            Quit();
            return;
        }
        _ = player.Run();
        if (settings.On) await Switch(true);
        watch.Start();
    }

    static Task<CoreWebView2Environment> Browser() =>
        // the desktop counts as "covered" to a browser, so it must not stop drawing by itself; and after a few crashes
        // of the graphics part a browser gives up on graphics until it is closed, which a wallpaper never is
        CoreWebView2Environment.CreateAsync(null, Path.Combine(Settings.Home, "browser"), new CoreWebView2EnvironmentOptions(
            "--disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-gpu-process-crash-limit --disable-domain-blocking-for-3d-apis"));

    DateTime renewed;

    /// <summary>Closes the browser behind both windows and starts a new one, because this one has no graphics any more.</summary>
    async Task Renew(string why)
    {
        if (busy || env == null || DateTime.Now - renewed < TimeSpan.FromMinutes(5)) return;
        busy = true;
        renewed = DateTime.Now;
        Settings.Log("new browser: " + why);
        try
        {
            var gone = new TaskCompletionSource();
            env.BrowserProcessExited += (_, _) => gone.TrySetResult();
            Remove();
            panel.Empty();
            if (await Task.WhenAny(gone.Task, Task.Delay(12000)) != gone.Task) Settings.Log("the old browser is still there");
            env = await Browser();
            await panel.Open(env, pages, "panel.html");
        }
        catch (Exception e) { Settings.Log("new browser failed: " + e); }
        finally { busy = false; }
        if (settings.On) await Switch(true);
    }

    async Task Switch(bool on)
    {
        if (busy || env == null) return;
        busy = true;
        problem = null;
        try
        {
            Remove();
            if (on && !await Put()) problem = "Windows didn't let the wallpaper onto the desktop. Try switching it on again.";
            settings.On = on && problem == null;
            settings.Save();
        }
        catch (Exception e)
        {
            Settings.Log("switch failed: " + e);
            Remove();
            settings.On = false;
            problem = "The wallpaper couldn't start. Try switching it on again.";
        }
        finally { busy = false; }
        Tell();
    }

    async Task<bool> Put()
    {
        reel = null;
        sonoOpen = sonoByHand = false;
        var form = wallpaper = new WallpaperForm(Screen);
        form.Ready += () => { sent = ""; SendSettings(); desk = ""; SendDesk(); SendSong(); form.Send("clock", player.Clock); form.Send("covered", covered); SendSonoverse(); if (sonoOpen) { sonoOpen = false; hand.Wheel = false; Tell(); } if (sonoWanted) { sonoWanted = false; form.Send("sono", "open"); } };
        form.Lost += () => OnPage(async () => { Settings.Log("the display stopped, starting it again"); await Task.Delay(1500); await Renew("it closed"); });
        form.Asked += async (name, value) => 
        {
            if (name == "press") await player.Press(value.GetString()!);
            if (name == "nographics") OnPage(async () => await Renew("no graphics"));
            if (name == "score") divinity.Tried(value.GetString() ?? "");
            if (name == "reel") { reel = value; Tell(); }
            if (name == "poster") SavePoster(value.GetString()!);
            if (name == "sono") { sonoOpen = value.GetProperty("open").GetBoolean(); sonoByHand = sonoOpen && (sonoByHand || value.TryGetProperty("hands", out _)); if (!sonoOpen) { hand.Wheel = false; find?.End(); } Tell(); }
            if (name == "wheel") hand.Wheel = value.GetBoolean();
            if (name == "seen") sonoverse.Seen(value[0].GetString()!, value[1].GetInt32());
            if (name == "play") { var key = value.GetString()!; form.Send("play", new { key, ok = await sonoverse.Start(key) }); }
            if (name == "spotify") sonoverse.Open(value.GetString()!);
            if (name == "visit") form.Send("visit", (await sonoverse.Visit(value.GetString()!, divinity.ScoreOf))!);
            if (name == "find") { find?.End(); if (value.ValueKind == JsonValueKind.Array) Ask(Whole(value, Screen)); }
            if (name == "seek") await player.Seek(value.GetDouble());
            if (name == "zones") { var s = Screen; hand.Zones = [.. value.EnumerateArray().Select(z => Whole(z, s))]; }
        };
        Desktop.Conceal(form.Handle);   // on screen but invisible until it sits behind the icons
        form.Show();
        await form.Open(env!, pages, "index.html?side=" + settings.Side);
        if (!Desktop.Attach(form.Handle, Screen)) { Remove(); return false; }
        pointer.Start();
        hand.Start();
        Listen();
        return true;
    }

    void Remove()
    {
        pointer.Stop();
        hand.Wheel = false;
        find?.End();
        sonoOpen = sonoByHand = false;
        hand.Stop();
        sound.On = false;
        if (wallpaper == null) return;
        var old = wallpaper;
        wallpaper = null;
        old.Dispose();
        Desktop.Repaint();
    }

    async Task Watch()
    {
        if (busy || !settings.On || wallpaper == null) return;
        divinity.Tick();
        Drift();
        var hidden = Desktop.Covered(Screen);
        if (hidden != covered) { covered = hidden; wallpaper.Send("covered", covered); Listen(); }
        if (wallpaper.IsDisposed || !Desktop.Keep(wallpaper.Handle, Screen))
        {
            Settings.Log("desktop changed, putting the wallpaper back");
            await Task.Delay(1500);   // Explorer may still be starting
            await Switch(true);
            if (problem != null) { settings.On = true; settings.Save(); }   // keep trying
        }
        else if (!covered) SendDesk();
    }

    static Rectangle Whole(JsonElement z, Rectangle s) => Rectangle.FromLTRB(
        s.X + (int)(z[0].GetDouble() * s.Width), s.Y + (int)(z[1].GetDouble() * s.Height), s.X + (int)(z[2].GetDouble() * s.Width), s.Y + (int)(z[3].GetDouble() * s.Height));

    void FollowPointer()
    {
        if (covered || wallpaper == null) return;
        var here = Desktop.PointerOnDesktop(out var at) || hand.Holding;
        if (!here && !away) Touch("away", at);
        if (here && (at != last || away)) Touch("move", last = at);
        away = !here;
    }

    void Touch(string what, Point at)
    {
        var s = Screen;
        wallpaper?.Send("pointer", new { what, x = (at.X - s.X) / (double)s.Width, y = (at.Y - s.Y) / (double)s.Height });
    }

    async Task Panel(string name, JsonElement value)
    {
        switch (name)
        {
            case "minimise": panel.WindowState = FormWindowState.Minimized; return;
            case "close": panel.Close(); return;
            case "press": await player.Press(value.GetString()!); return;
            case "seek": await player.Seek(value.GetDouble()); return;
            case "power": await Switch(value.GetBoolean()); break;
            case "startup": Settings.StartsWithWindows = value.GetBoolean(); break;
            case "offset": settings.Offset = Math.Clamp(value.GetInt32(), -5000, 5000); settings.Save(); SendSettings(); break;
            case "artist": settings.Artist = value.GetBoolean(); settings.Save(); SendSettings(); break;
            case "duet": settings.Duet = value.GetBoolean(); settings.Save(); SendSettings(); break;
            case "rain": settings.Rain = value.GetBoolean(); settings.Save(); SendSettings(); break;
            case "hover": settings.Hover = value.GetBoolean(); settings.Save(); SendSettings(); break;
            case "divinity": settings.Divinity = value.GetBoolean(); settings.Save(); divinity.Tick(); SendSong(); SendSonoverse(); break;
            case "divineStyle": settings.DivineStyle = value.GetString() == "art" ? "art" : "real"; settings.Save(); divinity.Tick(); SendSong(); SendSonoverse(); break;
            case "detail": settings.Detail = value.GetString()!; settings.Save(); SendSettings(); break;
            case "signin": divinity.SignIn(); break;
            case "sonoverse": await OpenSonoverse(); break;
            case "icons": Desktop.IconsShown = value.GetBoolean(); SendDesk(); break;
            case "sonoDrift": settings.SonoDrift = value.GetBoolean(); settings.Save(); if (!settings.SonoDrift && sonoOpen && !sonoByHand) wallpaper?.Send("sono", "close"); break;
            case "remix": divinity.Remix(); break;
            case "poster": wallpaper?.Send("poster", true); break;
            case "hoverStyles":
                var picked = value.GetString()!.Split(' ');
                settings.HoverStyles = string.Join(' ', Settings.AllHoverStyles.Where(picked.Contains));
                settings.Save(); SendSettings();
                break;
            case "side":
                settings.Side = value.GetString() == "left" ? "left" : "right";
                settings.Save();
                if (settings.On) await Switch(true);
                break;
        }
        Tell();
    }

    void SendSettings() => wallpaper?.Send("settings", new { offset = settings.Offset, duet = settings.Duet, artist = settings.Artist, detail = settings.Detail, rain = settings.Rain, hover = settings.Hover ? settings.HoverStyles : "" });

    bool wasPlaying;
    string universe = "";
    void SendSonoverse()
    {
        if (wallpaper == null) return;
        var data = sonoverse.Tell(divinity.ScoreOf, settings.Divinity && settings.DivineStyle != "art");
        var now = $"{wallpaper.Handle}{wallpaper.Loads}{JsonSerializer.Serialize(data)}";
        if (now != universe && wallpaper.Send("sonoverse", data)) universe = now;
    }

    /// <summary>Opens Sonoverse on the desktop, or closes it, whichever it is not. The app window steps aside so that it can be seen.</summary>
    async Task OpenSonoverse()
    {
        if (sonoOpen && sonoByHand) { wallpaper?.Send("sono", "close"); return; }
        if (wallpaper == null) { sonoWanted = true; await Switch(true); if (wallpaper == null) { sonoWanted = false; return; } }
        else if (!sonoOpen) { SendSonoverse(); wallpaper.Send("sono", "open"); }
        else wallpaper.Send("sono", "open");
        sonoByHand = true;
        if (panel.Visible) panel.WindowState = FormWindowState.Minimized;
    }

    /// <summary>When the music has stopped for a while, the wallpaper drifts through Sonoverse until it plays again. Once closed by hand it waits for the next silence.</summary>
    void Drift()
    {
        if (player.Clock.playing) { drifted = false; return; }
        if (!settings.SonoDrift || drifted || sonoOpen || covered || wallpaper == null || sonoverse.Count == 0 || sonoverse.Quiet < 20) return;
        drifted = true;
        SendSonoverse();
        wallpaper.Send("sono", "drift");
    }

    void Ask(Rectangle button)
    {
        var s = Screen;
        int w = Math.Max(button.Width * 3, s.Width / 5), h = button.Height * 5 / 4;
        var form = find = new FindForm(new(Math.Clamp(button.X + (button.Width - w) / 2, s.X, s.Right - w), button.Y - h - button.Height / 2, w, h));
        form.Said += (what, text) =>
        {
            if (what == "text") wallpaper?.Send("find", new { text });
            if (what == "go") wallpaper?.Send("find", new { text, go = true });
            if (what is "up" or "down") wallpaper?.Send("find", new { text, by = what == "up" ? -1 : 1 });
            if (what == "end") { if (find == form) find = null; OnPage(() => { if (find == null) wallpaper?.Send("find", null!); }); }
        };
        form.Show();
    }

    string sent = "";
    void SendSong()
    {
        if (wallpaper == null || player.Song is not { } s) return;
        // progress news also lands here, so the page only hears about what is new to it
        var now = $"{wallpaper.Handle}|{s}|{player.Lines?.Count}|{worlds.World}|{divinity.Score}";
        if (now == sent) return;
        if (wallpaper.Send("song", new { title = s.Title, artist = s.Artist, duration = s.Duration * 1000, lyrics = player.Lines ?? [], world = worlds.World, score = divinity.Score })) sent = now;
    }

    /// <summary>Tells the page where the icons are, so the words stay clear of them.</summary>
    void SendDesk()
    {
        var s = Screen;
        double[] Part(Rectangle r) => [Math.Round((r.Left - s.X) / (double)s.Width, 4), Math.Round((r.Top - s.Y) / (double)s.Height, 4),
            Math.Round((r.Right - s.X) / (double)s.Width, 4), Math.Round((r.Bottom - s.Y) / (double)s.Height, 4)];
        var found = Desktop.Icons();
        hand.Icons = [.. found];
        var data = new { icons = found.Where(s.IntersectsWith).Select(Part).ToArray(), area = Part(System.Windows.Forms.Screen.PrimaryScreen!.WorkingArea) };
        var now = JsonSerializer.Serialize(data);
        if (now == desk || wallpaper?.Send("desk", data) != true) return;
        desk = now;
        Settings.Log($"desktop: {data.icons.Length} icons");
    }

    void Tell()
    {
        power.Text = settings.On ? "Turn off" : "Turn on";
        sono.Text = sonoOpen && sonoByHand ? "Close Sonoverse" : "Open Sonoverse";
        panel.Send("state", new
        {
            on = settings.On, side = settings.Side, offset = settings.Offset, duet = settings.Duet, withArtist = settings.Artist, hover = settings.Hover, hoverStyles = settings.HoverStyles, startup = Settings.StartsWithWindows, problem,
            divinity = settings.Divinity, divineStyle = settings.DivineStyle, detail = settings.Detail, divine = divinity.Saying, writing = divinity.Working, signin = divinity.NeedsSignIn, world = divinity.Score != null,
            title = player.Song?.Title, artist = player.Song?.Artist, playing = player.Clock.playing, doing = worlds.Doing, lines = player.Lines?.Count,
            // for the small stage and the reel; the words themselves stay out of it
            icons = Desktop.IconsShown, sonoOpen, sonoDrift = settings.SonoDrift, rain = settings.Rain, planets = sonoverse.Count,
            art = worlds.World, score = divinity.Score, reel, clock = player.Clock, duration = player.Song?.Duration, marks = player.Lines?.Select(l => new[] { l.t, l.end ?? 0 }),
        });
    }

    void SavePoster(string picture)
    {
        const string start = "data:image/png;base64,";
        if (!picture.StartsWith(start) || player.Song is not { } s) return;
        try
        {
            var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "Lyric Wallpaper");
            Directory.CreateDirectory(folder);
            var name = string.Concat(s.Title.Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '-' : c));
            var file = Path.Combine(folder, name + ".png");
            for (var i = 2; File.Exists(file); i++) file = Path.Combine(folder, $"{name} {i}.png");
            File.WriteAllBytes(file, Convert.FromBase64String(picture[start.Length..]));
            tray.ShowBalloonTip(4000, "Poster saved", file, ToolTipIcon.None);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or FormatException) { Settings.Log("poster: " + e.Message); }
    }

    void ShowPanel()
    {
        panel.Show();
        if (panel.WindowState == FormWindowState.Minimized) panel.WindowState = FormWindowState.Normal;
        panel.Activate();
    }

    void Quit()
    {
        panel.Quitting = true;
        find?.End();
        divinity.Stop();
        sound.On = false;
        watch.Stop();
        Remove();
        tray.Visible = false;
        panel.Dispose();
        ExitThread();
    }
}
