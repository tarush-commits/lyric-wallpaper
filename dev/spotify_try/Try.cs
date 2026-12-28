// Starts one song the way Sonoverse does, and says what happened: spotify_try "Title" "Artist"
using LyricWallpaper;
using Timer = System.Windows.Forms.Timer;

static class Try
{
    [STAThread]
    static void Main(string[] args)
    {
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        var start = new Timer { Interval = 1500, Enabled = true };
        start.Tick += async (_, _) =>
        {
            start.Stop();
            var player = new Player();
            _ = player.Run();
            await Task.Delay(1000);
            Console.WriteLine($"before: {player.Song?.Title} / playing {player.Clock.playing}");
            var from = DateTime.Now;
            var ok = await new Spotify(player).Play(args[0], args[1], (t, a) => t.StartsWith(args[0], StringComparison.OrdinalIgnoreCase) && a.StartsWith(args[1], StringComparison.OrdinalIgnoreCase));
            var pos = (player.Clock.pos + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - player.Clock.at) / 1000.0;
            Console.WriteLine($"ok {ok} after {(DateTime.Now - from).TotalSeconds:0.0} s: {player.Song?.Title} / {player.Song?.Artist} / playing {player.Clock.playing} at {pos:0.0} s");
            Application.Exit();
        };
        Application.Run();
    }
}
