using Windows.Media.Control;
using Session = Windows.Media.Control.GlobalSystemMediaTransportControlsSession;
using Status = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus;

namespace LyricWallpaper;

sealed record Song(string Title, string Artist, string Album, double Duration);
sealed record Clock(long pos, long at, bool playing);

/// <summary>Follows Spotify, in Brave or in its own app, through Windows' media controls.</summary>
sealed class Player
{
    public Song? Song { get; private set; }
    public Clock Clock { get; private set; } = new(0, 0, false);
    /// <summary>Null while the lookup is still running.</summary>
    public List<Line>? Lines { get; private set; }
    public event Action? SongChanged, ClockChanged;

    GlobalSystemMediaTransportControlsSessionManager? manager;
    Session? session;

    /// <summary>Runs on the UI thread, so events arrive there too.</summary>
    public async Task Run()
    {
        while (true)
        {
            try
            {
                manager ??= await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
                await Look();
            }
            catch (Exception e) { Settings.Log("media controls: " + e.Message); await Task.Delay(1000); }
            await Task.Delay(250);
        }
    }

    static bool Playing(Session s) => s.GetPlaybackInfo()?.PlaybackStatus == Status.Playing;

    async Task Look()
    {
        session = manager!.GetSessions()
            .Select(s => (Session: s, App: (s.SourceAppUserModelId ?? "").ToLowerInvariant()))
            .Where(s => s.App.Contains("spotify") || s.App.Contains("brave"))
            .OrderByDescending(s => Playing(s.Session)).ThenByDescending(s => s.App.Contains("spotify"))
            .Select(s => s.Session).FirstOrDefault();
        if (session == null) { Rest(); return; }

        var line = session.GetTimelineProperties();
        var playing = Playing(session);
        var info = await session.TryGetMediaPropertiesAsync();
        // Between songs Brave blanks everything and dates it 1601: hold still until it is back.
        if (string.IsNullOrEmpty(info?.Title) || line.EndTime <= TimeSpan.Zero || line.LastUpdatedTime.Year < 2000) { Rest(); return; }

        var song = new Song(info.Title, info.Artist ?? "", info.AlbumTitle ?? "", Math.Round(line.EndTime.TotalSeconds));
        if (Song is null || (song.Title, song.Artist, song.Duration) != (Song.Title, Song.Artist, Song.Duration))
        {
            Song = song;
            Lines = null;
            SongChanged?.Invoke();
            _ = FindLyrics(song);
        }
        // Position is only right as of LastUpdatedTime; the page counts on from there.
        var at = Math.Min(line.LastUpdatedTime.ToUnixTimeMilliseconds(), DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        Tell(new((long)line.Position.TotalMilliseconds, at, playing));
    }

    void Rest() { if (Clock.playing) Tell(Clock with { playing = false }); }

    void Tell(Clock clock)
    {
        if (clock == Clock) return;
        Clock = clock;
        ClockChanged?.Invoke();
    }

    async Task FindLyrics(Song song)
    {
        List<Line>? found = null;
        foreach (var wait in new[] { 0, 5, 20 })
        {
            await Task.Delay(wait * 1000);
            if (Song != song) return;
            found = await Lyrics.Find(song.Title, song.Artist, song.Album, song.Duration);
            if (found != null) break;
        }
        if (Song != song) return;
        Lines = found ?? [];
        Settings.Log($"{song.Title} / {song.Artist} / {song.Duration}s: {Lines.Count} lines");
        SongChanged?.Invoke();
    }

    /// <summary>The cover as Windows has it, which is small.</summary>
    public async Task<byte[]?> Thumbnail()
    {
        try
        {
            var info = session == null ? null : await session.TryGetMediaPropertiesAsync();
            if (info?.Thumbnail == null || info.Title != Song?.Title) return null;
            using var stream = await info.Thumbnail.OpenReadAsync();
            using var copy = new MemoryStream();
            await stream.AsStreamForRead().CopyToAsync(copy);
            return copy.Length > 0 ? copy.ToArray() : null;
        }
        catch (Exception e) { Settings.Log("cover: " + e.Message); return null; }
    }

    public async Task Seek(double ms)
    {
        if (session == null || Song == null) return;
        try
        {
            var to = TimeSpan.FromMilliseconds(Math.Clamp(ms, 0, Song.Duration * 1000 - 500));
            if (!await session.TryChangePlaybackPositionAsync(to.Ticks)) Settings.Log($"seek to {to:m\\:ss} refused");
        }
        catch (Exception e) { Settings.Log("seek: " + e.Message); }
    }

    /// <summary>Plays the current song from its beginning.</summary>
    public async Task<bool> Restart()
    {
        if (session == null) return false;
        try { await session.TryChangePlaybackPositionAsync(0); return Playing(session) || await session.TryPlayAsync(); }
        catch (Exception e) { Settings.Log("start: " + e.Message); return false; }
    }

    public async Task Press(string button)
    {
        if (session == null) return;
        try
        {
            _ = button switch
            {
                "toggle" => await session.TryTogglePlayPauseAsync(),
                "next" => await session.TrySkipNextAsync(),
                "previous" => await session.TrySkipPreviousAsync(),
                _ => false,
            };
        }
        catch (Exception e) { Settings.Log("button: " + e.Message); }
    }
}
