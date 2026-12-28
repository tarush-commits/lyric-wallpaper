using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Timer = System.Windows.Forms.Timer;

namespace LyricWallpaper;

/// <summary>One song of the user's music, as Sonoverse remembers it.</summary>
sealed class Heard
{
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    public string Artist { get; set; } = "";
    public string Album { get; set; } = "";
    public double Duration { get; set; }
    /// <summary>The folder with its artwork, as the pages name it.</summary>
    public string World { get; set; } = "";
    public int Plays { get; set; }
    public long First { get; set; }
    public long Last { get; set; }
    /// <summary>What is left of the dust from before the last play, 0 to 1.</summary>
    public double Scar { get; set; }
    /// <summary>The stage the user has seen it at, counted from 1.</summary>
    public int Seen { get; set; }
}

/// <summary>
/// Counts what is played, for as long as the app runs, and keeps it on this computer only. A play counts once about
/// half of the song was heard. The page draws a galaxy from it.
/// </summary>
sealed class Sonoverse
{
    sealed class Book
    {
        public List<Heard> Songs { get; set; } = [];
        /// <summary>How often one song followed another, by their two ids with a bar between them.</summary>
        public Dictionary<string, int> Links { get; set; } = [];
        public bool Seeded { get; set; }
    }

    static readonly string FilePath = Path.Combine(Settings.Home, "sonoverse.json");
    static readonly JsonSerializerOptions Neat = new() { WriteIndented = true };
    readonly Player player;
    readonly Worlds worlds;
    readonly Spotify spotify;
    readonly Timer clock = new() { Interval = 1000 };
    readonly Book book;
    readonly bool broken;
    Song? song;
    bool counted;
    double heard, reached;
    long ticked, quiet;
    string lastPlayed = "";
    long lastEnd;

    public event Action? Changed;

    public Sonoverse(Player player, Worlds worlds)
    {
        (this.player, this.worlds, spotify) = (player, worlds, new(player));
        book = Read(out broken);
        if (!book.Seeded && !broken)
        {
            try { Seed(); } catch (Exception e) { Settings.Log("sonoverse, first planets: " + e.Message); }
            book.Seeded = true;
            Save();
        }
        Tidy();
        ticked = quiet = Environment.TickCount64;
        clock.Tick += (_, _) => Tick();
        clock.Start();
    }

    /// <summary>For how long no music has been playing, in seconds.</summary>
    public double Quiet => player.Clock.playing ? 0 : (Environment.TickCount64 - quiet) / 1000.0;
    public int Count => book.Songs.Count;

    static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    /// <summary>The single and the album name the guests differently, and it is still the same song. A remix or a live version is another.</summary>
    static string Id(string title, string artist)
    {
        var bare = Regex.Replace(title, @"\s*[(\[](feat|ft|with)\b[^)\]]*[)\]]", "", RegexOptions.IgnoreCase).Replace('\u2019', '\'').Trim();
        return Convert.ToHexString(System.Security.Cryptography.SHA1.HashData(System.Text.Encoding.UTF8.GetBytes($"{artist.Split(',')[0].Trim()}|{bare}".ToLowerInvariant())))[..16];
    }
    Heard? Find(string id) => book.Songs.Find(s => s.Id == id);
    static bool Same(Song a, Song b) => (a.Title, a.Artist) == (b.Title, b.Artist);

    void Tick()
    {
        var now = Environment.TickCount64;
        var passed = Math.Min(now - ticked, 3000) / 1000.0;   // the laptop may have slept in between
        ticked = now;
        if (!player.Clock.playing || player.Song is not { } s) { return; }
        quiet = now;
        var pos = (player.Clock.pos + Now - player.Clock.at) / 1000.0;
        // a song on repeat starts from the front again, and that is another play
        if (song is null || !Same(s, song) || counted && pos < s.Duration * 0.15 && reached > s.Duration * 0.5) { counted = false; heard = reached = 0; }
        song = s;
        heard += passed;
        reached = Math.Max(reached, pos);
        if (Find(Id(s.Title, s.Artist)) is { } known && Artwork(known)) { Save(); Changed?.Invoke(); }
        if (counted || s.Duration < 30 || heard < s.Duration * 0.5 || !IsSong(s)) return;
        counted = true;
        Play(s);
    }

    /// <summary>The browser plays videos and adverts too. A song has an album or timed lyrics, and somebody who sings it.</summary>
    bool IsSong(Song s) => s.Artist != "" && s.Title != "Advertisement" && (s.Album != "" || player.Lines is { Count: > 0 });

    void Play(Song s)
    {
        var id = Id(s.Title, s.Artist);
        var now = Now;
        var it = Find(id);
        if (it == null) book.Songs.Add(it = new() { Id = id, Title = s.Title, Artist = s.Artist, First = now });
        // a play takes a third of the dust away at once, and the rest goes with the next ones
        else it.Scar = Math.Max(0, Neglect(it, now) - 0.35) is var left && left < 0.05 ? 0 : left;
        if (it.Plays == 0) it.First = Math.Min(it.First, now);
        it.Album = s.Album;
        it.Duration = s.Duration;
        it.Plays++;
        it.Last = now;
        Artwork(it);
        if (lastPlayed != "" && lastPlayed != id && now - lastEnd < 20 * 60 * 1000)
        {
            var pair = string.CompareOrdinal(lastPlayed, id) < 0 ? $"{lastPlayed}|{id}" : $"{id}|{lastPlayed}";
            book.Links[pair] = book.Links.GetValueOrDefault(pair) + 1;
        }
        (lastPlayed, lastEnd) = (id, now);
        Settings.Log($"sonoverse: {s.Title}, play {it.Plays}");
        Save();
        Changed?.Invoke();
    }

    /// <summary>Has to agree with the page: dust after a month without a play, all of it after three.</summary>
    static double Neglect(Heard s, long now) => Math.Max(s.Scar, Math.Clamp(((now - s.Last) / 864e5 - 30) / 60, 0, 1));

    bool Artwork(Heard s)
    {
        if (player.Song is not { } now || Id(now.Title, now.Artist) != s.Id || !worlds.Belongs(now) || worlds.World.EndsWith("-quick/") || worlds.World == s.World) return false;
        s.World = worlds.World;
        return true;
    }

    public void Seen(string id, int stage)
    {
        if (Find(id) is not { } s || s.Seen >= stage + 1) return;
        s.Seen = stage + 1;
        Save();
    }

    /// <summary>All of it, the way the page wants it. "realistic" says that songs get a Realistic world when they are played.</summary>
    public object Tell(Func<string, string?> score, bool realistic) => new
    {
        songs = book.Songs.Select(s => new
        {
            id = s.Id, title = s.Title, artist = s.Artist, plays = s.Plays, first = s.First, last = s.Last, scar = s.Scar, seen = s.Seen,
            world = Here(s) ? s.World : "", score = Here(s) ? score(s.World) : null,
        }),
        links = book.Links.Select(l => new object[] { l.Key[..l.Key.IndexOf('|')], l.Key[(l.Key.IndexOf('|') + 1)..], l.Value }),
        now = player.Song is { } p ? Id(p.Title, p.Artist) : null,
        playing = player.Clock.playing,
        realistic,
    };

    /// <summary>Puts songs together that were kept as two.</summary>
    void Tidy()
    {
        var was = book.Songs.ToDictionary(s => s, s => s.Id);
        foreach (var s in book.Songs) s.Id = Id(s.Title, s.Artist);
        if (was.All(p => p.Key.Id == p.Value)) return;
        var now = was.GroupBy(p => p.Value).ToDictionary(g => g.Key, g => g.First().Key.Id);
        book.Songs = [.. book.Songs.GroupBy(s => s.Id).Select(g =>
        {
            var one = g.OrderByDescending(s => s.Plays).ThenBy(s => s.Title.Length).First();
            (one.Plays, one.First, one.Last, one.Seen) = (g.Sum(s => s.Plays), g.Min(s => s.First), g.Max(s => s.Last), g.Max(s => s.Seen));
            return one;
        })];
        var links = new Dictionary<string, int>();
        foreach (var (pair, n) in book.Links)
        {
            var ends = pair.Split('|').Select(id => now.GetValueOrDefault(id, id)).Order(StringComparer.Ordinal).ToArray();
            if (ends[0] != ends[1]) links[string.Join('|', ends)] = links.GetValueOrDefault(string.Join('|', ends)) + n;
        }
        book.Links = links;
        Save();
    }

    static bool Here(Heard s) => s.World != "" && File.Exists(Path.Combine(Settings.Pages, s.World, "meta.json"));

    /// <summary>What the page needs to put a song on stage that is not playing.</summary>
    public async Task<object?> Visit(string id, Func<string, string?> score)
    {
        if (Find(id) is not { } s) return null;
        var lines = await Lyrics.Find(s.Title, s.Artist, s.Album, s.Duration) ?? [];
        return new { title = s.Title, artist = s.Artist, duration = s.Duration * 1000, lyrics = lines, world = Here(s) ? s.World : null, score = Here(s) ? score(s.World) : null };
    }

    /// <summary>Has Spotify play the song from its beginning. False when it could not be made to.</summary>
    public async Task<bool> Start(string id) => Find(id) is { } s && await spotify.Play(s.Title, s.Artist, (title, artist) => Id(title, artist) == id);

    /// <summary>Looks the song up in Spotify's web player, in Brave when it is there, since that is where the music plays.</summary>
    public void Open(string id)
    {
        if (Find(id) is not { } s) return;
        var url = "https://open.spotify.com/search/" + Uri.EscapeDataString($"{s.Title} {s.Artist}") + "/tracks";
        try
        {
            if (Spotify.Brave() is { } brave) { var start = new ProcessStartInfo(brave) { UseShellExecute = false }; start.ArgumentList.Add(url); Process.Start(start)?.Dispose(); }
            else Process.Start(new ProcessStartInfo(url) { UseShellExecute = true })?.Dispose();
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException) { Settings.Log("spotify: " + e.Message); }
    }

    /* ---------- on disk ---------- */

    static Book Read(out bool broken)
    {
        broken = false;
        foreach (var file in new[] { FilePath, FilePath + ".before" })
        {
            try { if (File.Exists(file) && JsonSerializer.Deserialize<Book>(File.ReadAllText(file)) is { } b) return b; }
            catch (Exception e) when (e is JsonException or NotSupportedException)
            {
                Settings.Log("sonoverse: " + e.Message);
                try { File.Copy(file, file + ".damaged", true); } catch (IOException) { }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Settings.Log("sonoverse: " + e.Message); broken = true; }
        }
        return new();
    }

    /// <summary>Written beside the old one and then swapped in, so that a crash can never cost the history.</summary>
    void Save()
    {
        if (broken) return;   // it could not be read, so it must not be written over
        try
        {
            Directory.CreateDirectory(Settings.Home);
            File.WriteAllText(FilePath + ".new", JsonSerializer.Serialize(book, Neat));
            if (File.Exists(FilePath)) File.Replace(FilePath + ".new", FilePath, FilePath + ".before"); else File.Move(FilePath + ".new", FilePath);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Settings.Log("sonoverse: " + e.Message); }
    }

    /// <summary>
    /// The songs from before Sonoverse, once: the log says when each one's artwork was made, and the folders say the same
    /// from their side. They come in without any plays, because nobody counted those.
    /// </summary>
    void Seed()
    {
        var log = Path.Combine(Settings.Home, "log.txt");
        var folder = Path.Combine(Settings.Pages, "worlds");
        if (!File.Exists(log)) return;
        var made = Directory.Exists(folder)
            ? Directory.GetDirectories(folder).Where(d => !Path.GetFileName(d).Contains('-') && File.Exists(Path.Combine(d, "meta.json"))).Select(d => (Name: Path.GetFileName(d), At: File.GetLastWriteTime(Path.Combine(d, "meta.json")))).ToList()
            : [];
        var songs = new Dictionary<string, Heard>();
        var last = new Dictionary<string, Heard>();   // by title
        foreach (var line in File.ReadLines(log))
        {
            if (line.Length < 25 || !DateTime.TryParseExact(line[..23], "yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture, DateTimeStyles.None, out var at)) continue;
            var text = line[24..];
            if (Regex.Match(text, @"^(.+) / (.+) / ([\d.]+)s: (\d+) lines$") is { Success: true } m && m.Groups[4].Value != "0")
            {
                string title = m.Groups[1].Value, artist = m.Groups[2].Value, id = Id(title, artist);
                var when = new DateTimeOffset(at).ToUnixTimeMilliseconds();
                if (!songs.TryGetValue(id, out var s)) songs[id] = s = new() { Id = id, Title = title, Artist = artist, Duration = double.Parse(m.Groups[3].Value, CultureInfo.InvariantCulture), First = when };
                s.Last = when;
                last[title] = s;
            }
            else if (Regex.Match(text, @"^artwork for (.+): cover (?:large|small), ") is { Success: true } a && last.TryGetValue(a.Groups[1].Value, out var s)
                && made.Where(f => Math.Abs((f.At - at).TotalSeconds) < 4).OrderBy(f => Math.Abs((f.At - at).TotalSeconds)).FirstOrDefault() is { Name: not null } found) s.World = $"worlds/{found.Name}/";
        }
        book.Songs.AddRange(songs.Values.Where(s => s.World != "" && Find(s.Id) == null));
        Settings.Log($"sonoverse: {book.Songs.Count} songs from before are its first planets");
    }
}

/// <summary>A small field to type in, laid over the wallpaper, which itself can never be typed into.</summary>
sealed class FindForm : Form
{
    readonly TextBox box = new() { BorderStyle = BorderStyle.None, BackColor = Color.FromArgb(24, 24, 29), ForeColor = Color.FromArgb(242, 238, 230), PlaceholderText = "Find a song or an artist" };
    /// <summary>What is typed; then "go", "up" and "down" for the keys, and "end" when the field has closed.</summary>
    public event Action<string, string>? Said;
    bool ended;

    public FindForm(Rectangle at)
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = box.BackColor;
        Bounds = at;
        box.Font = new Font("Segoe UI", at.Height * 0.36f, GraphicsUnit.Pixel);
        Controls.Add(box);
        box.SetBounds(at.Height / 2, (at.Height - box.PreferredHeight) / 2, at.Width - at.Height, box.PreferredHeight);
        box.TextChanged += (_, _) => Said?.Invoke("text", box.Text);
        Deactivate += (_, _) => End();
        Click += (_, _) => box.Focus();
    }

    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80; return p; } }   // a tool window: not in Alt+Tab

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        var round = 2;
        DwmSetWindowAttribute(Handle, 33, ref round, sizeof(int));
    }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        keybd_event(0, 0, 0, 0);   // Windows lets only the window that was touched last come to the front; the click went to the wallpaper
        SetForegroundWindow(Handle);
        Activate();
        box.Focus();
    }

    protected override bool ProcessCmdKey(ref Message m, Keys key)
    {
        switch (key)
        {
            case Keys.Escape: End(); return true;
            case Keys.Enter: Said?.Invoke("go", box.Text); End(); return true;
            case Keys.Up: Said?.Invoke("up", box.Text); return true;
            case Keys.Down: Said?.Invoke("down", box.Text); return true;
        }
        return base.ProcessCmdKey(ref m, key);
    }

    public void End()
    {
        if (ended) return;
        ended = true;
        Said?.Invoke("end", "");
        BeginInvoke(Close);
    }

    [System.Runtime.InteropServices.DllImport("user32")] static extern bool SetForegroundWindow(nint window);
    [System.Runtime.InteropServices.DllImport("user32")] static extern void keybd_event(byte key, byte scan, uint how, nuint extra);
    [System.Runtime.InteropServices.DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(nint window, int what, ref int value, int size);
}
