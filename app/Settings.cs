using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Win32;

namespace LyricWallpaper;

/// <summary>What the user chose, kept between runs.</summary>
sealed class Settings
{
    public bool On { get; set; }
    public string Side { get; set; } = "right";
    /// <summary>Milliseconds to move the lyrics; positive shows them sooner.</summary>
    public int Offset { get; set; }
    public bool Duet { get; set; }
    /// <summary>The artist stands beside the lyrics. The player card with the cover is there either way.</summary>
    public bool Artist { get; set; } = true;
    /// <summary>What the pointer does to the picture: any of "lyrics", "trail" and "dots", while Hover is on.</summary>
    public bool Hover { get; set; } = true;
    public string HoverStyles { get; set; } = "lyrics trail";
    public static readonly string[] AllHoverStyles = ["lyrics", "trail", "dots"];

    /// <summary>Whether Claude Opus may write worlds for songs, and how many it wrote on which day.</summary>
    public bool Divinity { get; set; }
    /// <summary>"real" for a film of real photos, "art" for a world of drawn shapes.</summary>
    public string DivineStyle { get; set; } = "real";
    /// <summary>Realistic worlds in full detail, however hard the graphics chip works; off draws them softer and cooler.</summary>
    public bool Sharp { get; set; } = true;
    /// <summary>On top of Sharp: Realistic worlds drawn with every pixel of the screen.</summary>
    public bool FullRes { get; set; }
    /// <summary>The two above as the one choice the window shows: "full", "sharp" or "cool".</summary>
    [JsonIgnore]
    public string Detail
    {
        get => !Sharp ? "cool" : FullRes ? "full" : "sharp";
        set { Sharp = value != "cool"; FullRes = value == "full"; }
    }
    public string DivineToday { get; set; } = "";
    /// <summary>Sonoverse comes by itself when the music has stopped for a while.</summary>
    public bool SonoDrift { get; set; } = true;
    /// <summary>Rain runs down behind the artist while a rainy or a sad song plays.</summary>
    public bool Rain { get; set; } = true;

    public static readonly string Home = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LyricWallpaper");
    public static readonly string Pages = Path.Combine(Home, "web");
    static readonly string FilePath = Path.Combine(Home, "settings.json");
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";

    public static Settings Load()
    {
        try { return JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath)) ?? new(); }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return new(); }
    }

    public void Save()
    {
        Directory.CreateDirectory(Home);
        File.WriteAllText(FilePath, JsonSerializer.Serialize(this));
    }

    public static bool StartsWithWindows
    {
        get
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKey);
            return key?.GetValue("LyricWallpaper") is string s && s.Contains(Environment.ProcessPath!, StringComparison.OrdinalIgnoreCase);
        }
        set
        {
            using var key = Registry.CurrentUser.CreateSubKey(RunKey);
            if (value) key.SetValue("LyricWallpaper", $"\"{Environment.ProcessPath}\" --quiet");
            else key.DeleteValue("LyricWallpaper", false);
        }
    }

    /// <summary>Unpacks the pages next to the settings, where the web view can read them.</summary>
    public static string UnpackPages()
    {
        var root = Pages;
        var me = Assembly.GetExecutingAssembly();
        foreach (var name in me.GetManifestResourceNames())
        {
            var rel = name.Replace('\\', '/');
            if (!rel.StartsWith("web/")) continue;
            var target = Path.Combine(root, rel[4..].Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            using var from = me.GetManifestResourceStream(name)!;
            using var to = File.Create(target);
            from.CopyTo(to);
        }
        return root;
    }

    public static void Log(string text)
    {
        try
        {
            Directory.CreateDirectory(Home);
            var file = Path.Combine(Home, "log.txt");
            if (File.Exists(file) && new FileInfo(file).Length > 500_000) File.Delete(file);
            File.AppendAllText(file, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff} {text}{Environment.NewLine}");
        }
        catch (IOException) { }
    }
}
