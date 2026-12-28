using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using SkiaSharp;

namespace LyricWallpaper;

/// <summary>
/// Finds each song's cover and has it made into a world of its own. A simple version from Windows' small
/// cover is ready within a second; the full one, from a large cover, follows and is kept for next time.
/// </summary>
sealed partial class Worlds(Player player)
{
    const string Handmade = "theme/";
    static readonly string Folder = Path.Combine(Settings.Pages, "worlds"), Tools = Path.Combine(Settings.Home, "models");
    static readonly HttpClient Web = new() { Timeout = Timeout.InfiniteTimeSpan };
    static readonly (string File, string Url, long Size, string Hash)[] Needed =
    [
        ("cutout.onnx", "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx", 178648008, "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a"),
        ("depth.onnx", "https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/v2.0.0/depth_anything_v2_vits.onnx", 99373606, "d2b11a11c1d4a12b47608fa65a17ee9a4c605b55ee1730c8e3b526304f2562be"),
    ];

    /// <summary>The folder with the current song's artwork, as the page names it.</summary>
    public string World { get; private set; } = Handmade;
    /// <summary>What is being prepared, in words for the app window; empty when nothing is.</summary>
    public string Doing { get; private set; } = "";
    public event Action? Changed;

    readonly SemaphoreSlim one = new(1);
    Song? made, shown;
    string lastSmall = "", lastAlbum = "";
    bool ready;

    static Worlds() => Web.DefaultRequestHeaders.UserAgent.ParseAdd("LyricWallpaper/3.3");

    /// <summary>Called on the UI thread whenever the song may have changed.</summary>
    public async void Follow()
    {
        if (player.Song is not { } song || made is { } m && (m.Title, m.Artist) == (song.Title, song.Artist)) return;
        made = song;
        try { await Make(song); }
        catch (Exception e) { Settings.Log("artwork failed: " + e); if (made == song) Say(""); }
    }

    /// <summary>Whether the artwork on show was made for this song, and not still for the one before.</summary>
    public bool Belongs(Song song) => made is { } m && (m.Title, m.Artist) == (song.Title, song.Artist) && shown is { } s && (s.Title, s.Artist) == (song.Title, song.Artist);

    bool Gone(Song song) => made != song;
    void Say(string what) { if (Doing != what) { Doing = what; Changed?.Invoke(); } }
    void Show(string world) { World = world; shown = made; Changed?.Invoke(); }

    async Task Make(Song song)
    {
        var id = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes($"{song.Artist}|{song.Album}|{song.Title}".ToLowerInvariant())))[..16];
        string full = Path.Combine(Folder, id), quick = Path.Combine(Folder, id + "-quick");
        if (Current(full)) { Say(""); Show($"worlds/{id}/"); return; }

        Say("Making this song's artwork.");
        var small = await Small(song);
        if (Gone(song)) return;
        if (small != null)
        {
            await Task.Run(() => { using var cover = SKBitmap.Decode(small); Art.Make(cover, quick, null); });
            if (Gone(song)) return;
            Show($"worlds/{id}-quick/");
        }
        var large = await Large(song, small);
        // neither the browser nor the search had it: the browser may still come round, so it is asked for a while longer
        for (var i = 0; i < 20 && !Gone(song) && large == null && small == null; i++)
        {
            Say("Waiting for this song's cover.");
            await Task.Delay(2000);
            if (Gone(song)) return;
            small = await Small(song);
            if (small != null || i % 5 == 4) large = await Large(song, small);
        }
        if (Gone(song) || (large ?? small) is not { } best) { if (!Gone(song)) { Settings.Log($"no cover for {song.Title}"); Say(""); } return; }
        await one.WaitAsync();   // one cover at a time keeps the laptop quiet
        try
        {
            if (Gone(song)) return;
            if (!await GetTools()) { Say(""); if (!Gone(song)) made = null; return; }   // tried again with the next change
            if (Gone(song)) return;
            Say("Making this song's artwork.");
            var from = DateTime.Now;
            await Task.Run(() =>
            {
                Thread.CurrentThread.Priority = ThreadPriority.BelowNormal;
                try
                {
                    using var cover = SKBitmap.Decode(best);
                    var making = full + "-making";
                    if (Directory.Exists(making)) Directory.Delete(making, true);
                    Art.Make(cover, making, new(Path.Combine(Tools, Needed[0].File), Path.Combine(Tools, Needed[1].File), FaceModel()));
                    if (Directory.Exists(full)) Directory.Delete(full, true);
                    Directory.Move(making, full);
                }
                finally { Thread.CurrentThread.Priority = ThreadPriority.Normal; }
            });
            Settings.Log($"artwork for {song.Title}: cover {(large != null ? "large" : "small")}, {(DateTime.Now - from).TotalSeconds:0.0}s, {File.ReadAllText(Path.Combine(full, "meta.json"))[..50]}");
            if (Gone(song)) return;
            Say(""); Show($"worlds/{id}/");
        }
        finally { one.Release(); }
        Tidy(quick);
    }

    /// <summary>Artwork from an older version of the app is made again. Versions 7 to 9 only changed what became a print before.</summary>
    static bool Current(string folder)
    {
        var meta = Path.Combine(folder, "meta.json");
        if (!File.Exists(meta)) return false;
        var text = File.ReadAllText(meta);
        var made = Regex.Match(text, "^{\"version\":(\\d+),") is { Success: true } m ? int.Parse(m.Groups[1].Value) : 0;
        return made == Art.Version || made >= 6 && !text.Contains("\"kind\":\"print\"");
    }

    static void Tidy(string quick)
    {
        // the page has moved on to the full world by now, so the quick ones can go
        _ = Task.Delay(8000).ContinueWith(_ => { try { Directory.Delete(quick, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } });
    }

    /// <summary>Windows can still show the last song's cover for a moment, so an unchanged one is given time.</summary>
    async Task<byte[]?> Small(Song song)
    {
        byte[]? got = null;
        for (var i = 0; i < 8 && !Gone(song); i++)
        {
            await Task.Delay(i == 0 ? 600 : 500);
            got = await player.Thumbnail();
            if (got != null && Icon(got)) { got = null; continue; }   // the browser has no cover ready yet
            if (got != null && Convert.ToHexString(SHA1.HashData(got)) != lastSmall) break;
        }
        // still the picture of a song from another album: better none than a wrong one
        if (got != null && song.Album != lastAlbum && Convert.ToHexString(SHA1.HashData(got)) == lastSmall) return null;
        lastAlbum = got != null ? song.Album : lastAlbum;
        if (got != null) lastSmall = Convert.ToHexString(SHA1.HashData(got));
        return got;
    }

    static bool Icon(byte[] picture)
    {
        using var b = SKBitmap.Decode(picture);
        return b == null || Art.IsIcon(b);
    }

    /// <summary>The same cover in a large size, from Apple's public music search. Only used when it looks the same.</summary>
    async Task<byte[]?> Large(Song song, byte[]? small)
    {
        using var seen = small == null ? null : SKBitmap.Decode(small);
        var artist = FirstArtist().Split(song.Artist)[0].Trim();
        var term = Uri.EscapeDataString($"{Brackets().Replace(song.Title, "")} {artist}".Trim());
        foreach (var country in new[] { "IN", "US" })
        {
            try
            {
                using var reply = JsonDocument.Parse(await Get($"https://itunes.apple.com/search?term={term}&media=music&entity=song&limit=12&country={country}", 25));
                var options = reply.RootElement.GetProperty("results").EnumerateArray()
                    .Where(r => r.TryGetProperty("artworkUrl100", out _) && r.TryGetProperty("artistName", out _))
                    .Select(r => (Url: r.GetProperty("artworkUrl100").GetString()!, Title: r.TryGetProperty("trackName", out var n) ? n.GetString() ?? "" : "", Artist: r.GetProperty("artistName").GetString()!,
                        Off: r.TryGetProperty("trackTimeMillis", out var t) ? Math.Abs(t.GetDouble() / 1000 - song.Duration) : 99))
                    .Where(r => r.Artist.Contains(artist, StringComparison.OrdinalIgnoreCase) || artist.Contains(r.Artist, StringComparison.OrdinalIgnoreCase))
                    .OrderBy(r => r.Off).DistinctBy(r => r.Url).Take(5);
                foreach (var o in options)
                {
                    if (Gone(song)) return null;
                    if (seen != null)
                    {
                        using var look = SKBitmap.Decode(await Get(o.Url, 20));
                        if (look == null || Art.Difference(look, seen) > 0.055) continue;
                    }
                    else if (o.Off > 3 || !Alike(o.Title, song.Title)) continue;
                    var big = await Get(o.Url.Replace("100x100bb", "1500x1500bb"), 60);
                    using var check = SKBitmap.Decode(big);
                    if (check?.Width >= 500) return big;
                }
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or IOException) { Settings.Log($"cover search {country}: {e.Message}"); }
        }
        return null;
    }

    /// <summary>The same title, whatever stands in brackets behind it.</summary>
    static bool Alike(string a, string b)
    {
        static string Bare(string s) => string.Concat(Brackets().Replace(s, "").ToLowerInvariant().Where(char.IsLetterOrDigit));
        var (x, y) = (Bare(a), Bare(b));
        return x == y || Math.Min(x.Length, y.Length) > 3 && (x.StartsWith(y) || y.StartsWith(x));
    }

    static async Task<byte[]> Get(string url, int seconds)
    {
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(seconds));
        return await Web.GetByteArrayAsync(url, stop.Token);
    }

    static byte[] FaceModel()
    {
        using var s = typeof(Worlds).Assembly.GetManifestResourceStream("faces.onnx")!;
        using var m = new MemoryStream(); s.CopyTo(m); return m.ToArray();
    }

    /// <summary>Fetches the two image models once. Drops in the connection are picked up where they stopped.</summary>
    async Task<bool> GetTools()
    {
        if (ready) return true;
        Directory.CreateDirectory(Tools);
        long all = Needed.Sum(n => n.Size), before = 0;
        foreach (var n in Needed)
        {
            string file = Path.Combine(Tools, n.File), part = file + ".part";
            for (var tries = 0; !File.Exists(file); tries++)
            {
                if (tries == 40) { Settings.Log("image models: gave up for now"); return false; }
                try
                {
                    var have = File.Exists(part) ? new FileInfo(part).Length : 0;
                    if (have > n.Size) { File.Delete(part); have = 0; }
                    if (have < n.Size)
                    {
                        using var ask = new HttpRequestMessage(HttpMethod.Get, n.Url);
                        if (have > 0) ask.Headers.Range = new RangeHeaderValue(have, null);
                        using var open = new CancellationTokenSource(TimeSpan.FromSeconds(40));
                        using var reply = await Web.SendAsync(ask, HttpCompletionOption.ResponseHeadersRead, open.Token);
                        reply.EnsureSuccessStatusCode();
                        if (have > 0 && reply.StatusCode != System.Net.HttpStatusCode.PartialContent) { File.Delete(part); have = 0; }
                        await using var from = await reply.Content.ReadAsStreamAsync();
                        await using var to = new FileStream(part, FileMode.Append);
                        var buffer = new byte[1 << 17];
                        while (true)
                        {
                            using var stall = new CancellationTokenSource(TimeSpan.FromSeconds(30));
                            var got = await from.ReadAsync(buffer, stall.Token);
                            if (got == 0) break;
                            await to.WriteAsync(buffer.AsMemory(0, got));
                            have += got;
                            Say($"Getting the artwork tools, once only: {(before + have) * 100 / all}%.");
                        }
                    }
                    if (new FileInfo(part).Length < n.Size) continue;
                    var hash = await Task.Run(() => { using var s = File.OpenRead(part); return Convert.ToHexStringLower(SHA256.HashData(s)); });
                    if (hash != n.Hash) { Settings.Log($"{n.File} arrived damaged, starting again"); File.Delete(part); continue; }
                    File.Move(part, file);
                    tries = 0;
                }
                catch (Exception e) when (e is HttpRequestException or OperationCanceledException or IOException)
                {
                    Settings.Log($"{n.File}: {e.Message}");
                    await Task.Delay(Math.Min(20, 2 + tries * 2) * 1000);
                }
            }
            before += n.Size;
        }
        return ready = true;
    }

    [GeneratedRegex(@"\s*[\(\[].*?[\)\]]|\s+-\s+.*$")] private static partial Regex Brackets();
    [GeneratedRegex(@",| & | x | feat\.? ", RegexOptions.IgnoreCase)] private static partial Regex FirstArtist();
}
