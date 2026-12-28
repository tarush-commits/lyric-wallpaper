using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace LyricWallpaper;

sealed record Line(long t, string text, long? end);

/// <summary>Finds timed lyrics on LRCLIB and keeps them on disk.</summary>
static partial class Lyrics
{
    static readonly HttpClient Web = new() { BaseAddress = new("https://lrclib.net/api/"), Timeout = TimeSpan.FromSeconds(15) };
    static readonly string Cache = Path.Combine(Settings.Home, "lyrics");

    static Lyrics() => Web.DefaultRequestHeaders.UserAgent.ParseAdd("LyricWallpaper/1.0");

    /// <summary>Empty when the song has no timed lyrics; null when the lookup itself failed.</summary>
    public static async Task<List<Line>?> Find(string title, string artist, string album, double seconds)
    {
        var id = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes($"{title}|{artist}|{seconds:0}".ToLowerInvariant())))[..16];
        var saved = Path.Combine(Cache, id + ".json");
        try
        {
            if (File.Exists(saved)) return JsonSerializer.Deserialize<List<Line>>(await File.ReadAllTextAsync(saved));
            var text = Timed(await Ask("get", ("track_name", title), ("artist_name", artist), ("album_name", album), ("duration", $"{seconds:0}")))
                ?? Nearest(await Ask("search", ("track_name", Tidy(title)), ("artist_name", FirstArtist().Split(artist)[0].Trim())), seconds);
            var lines = text is null ? [] : Parse(text);
            Directory.CreateDirectory(Cache);
            await File.WriteAllTextAsync(saved, JsonSerializer.Serialize(lines));
            return lines;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or IOException)
        {
            Settings.Log("lyrics lookup failed: " + e.Message);
            return null;
        }
    }

    static async Task<JsonElement?> Ask(string path, params (string Key, string Value)[] query)
    {
        var url = path + "?" + string.Join("&", query.Where(q => q.Value != "").Select(q => $"{q.Key}={Uri.EscapeDataString(q.Value)}"));
        using var reply = await Web.GetAsync(url);
        if (reply.StatusCode == HttpStatusCode.NotFound) return null;
        reply.EnsureSuccessStatusCode();
        return JsonDocument.Parse(await reply.Content.ReadAsStringAsync()).RootElement;
    }

    static string? Timed(JsonElement? song) =>
        song is { ValueKind: JsonValueKind.Object } s && s.TryGetProperty("syncedLyrics", out var l) && l.ValueKind == JsonValueKind.String
        && l.GetString() is { Length: > 0 } text ? text : null;

    static string? Nearest(JsonElement? found, double seconds)
    {
        if (found is not { ValueKind: JsonValueKind.Array } list) return null;
        return list.EnumerateArray()
            .Where(s => Timed(s) != null && s.TryGetProperty("duration", out var d) && d.ValueKind == JsonValueKind.Number)
            .Select(s => (Song: s, Off: Math.Abs(s.GetProperty("duration").GetDouble() - seconds)))
            .Where(s => s.Off <= 4).OrderBy(s => s.Off).Select(s => Timed(s.Song)).FirstOrDefault();
    }

    public static List<Line> Parse(string lrc)
    {
        var all = new List<Line>();
        foreach (var raw in lrc.Split('\n'))
        {
            var words = Tags().Replace(raw, "").Trim();
            foreach (Match m in Stamp().Matches(raw))
                all.Add(new((long)Math.Round((int.Parse(m.Groups[1].Value) * 60 + double.Parse(m.Groups[2].Value, System.Globalization.CultureInfo.InvariantCulture)) * 1000), words, null));
        }
        all = [.. all.OrderBy(l => l.t)];
        // an empty line marks where the singing stops, so it closes the line before it
        return [.. all.Select((l, i) => i + 1 < all.Count ? l with { end = all[i + 1].t } : l).Where(l => l.text != "")];
    }

    /// <summary>Drops "(feat. ...)", "- Remastered 2011" and similar, which rarely match.</summary>
    static string Tidy(string title) => Version().Replace(Guests().Replace(title, ""), "").Trim();

    [GeneratedRegex(@"\[(\d+):(\d+(?:\.\d+)?)\]")] private static partial Regex Stamp();
    [GeneratedRegex(@"\[[^\]]*\]|<[^>]*>")] private static partial Regex Tags();
    [GeneratedRegex(@"\s*[\(\[](feat|ft|with)\b[^\)\]]*[\)\]]", RegexOptions.IgnoreCase)] private static partial Regex Guests();
    [GeneratedRegex(@"\s+-\s+.*(remaster|version|edit|mix|live|from ).*$", RegexOptions.IgnoreCase)] private static partial Regex Version();
    [GeneratedRegex(@",| & | x | feat\.? ", RegexOptions.IgnoreCase)] private static partial Regex FirstArtist();
}
