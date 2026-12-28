using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace LyricWallpaper;

/// <summary>
/// Follows the loudness of what the speakers play: bass, treble, and the moment of each beat.
/// Only these three numbers leave this class. The sound itself is never kept.
/// </summary>
sealed class Sound
{
    /// <summary>Bass and treble from 0 to 1, and the strength of a new beat or 0. About 30 times a second, on a thread of its own.</summary>
    public event Action<double, double, double>? Heard;

    readonly Lock gate = new();
    WasapiLoopbackCapture? capture;
    string device = "";
    bool on;
    readonly System.Threading.Timer look;

    public Sound() => look = new(_ => Follow(), null, 3000, 3000);   // headphones come and go

    public bool On
    {
        set { if (on == value) return; on = value; Task.Run(Follow); }
    }

    void Follow()
    {
        lock (gate)
        {
            try
            {
                if (!on) { Close(); return; }
                using var devices = new MMDeviceEnumerator();
                var speaker = devices.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                if (capture != null && speaker.ID == device) return;
                Close();
                device = speaker.ID;
                var c = new WasapiLoopbackCapture(speaker);
                var ear = new Ear(c.WaveFormat.SampleRate, (b, h, k) => Heard?.Invoke(b, h, k));
                if (c.WaveFormat.BitsPerSample != 32) { Settings.Log("sound: unexpected format " + c.WaveFormat); c.Dispose(); return; }
                var channels = c.WaveFormat.Channels;
                c.DataAvailable += (_, e) => ear.Hear(e.Buffer, e.BytesRecorded, channels);
                c.RecordingStopped += (_, e) => { if (e.Exception != null) { Settings.Log("sound: " + e.Exception.Message); device = ""; } };
                c.StartRecording();
                capture = c;
                Settings.Log($"sound: listening, {c.WaveFormat.SampleRate} Hz, {channels} channels");
            }
            catch (Exception e) { Settings.Log("sound: " + e.Message); Close(); }
        }
    }

    void Close()
    {
        var c = capture;
        capture = null; device = "";
        if (c == null) return;
        try { c.StopRecording(); c.Dispose(); } catch (Exception e) { Settings.Log("sound: " + e.Message); }
    }
}

/// <summary>Turns samples into levels and beats.</summary>
sealed class Ear(int rate, Action<double, double, double> tell)
{
    const int N = 1024, Hop = 512;
    readonly float[] ring = new float[N];
    readonly double[] re = new double[N], im = new double[N];
    readonly double[] past = new double[43];   // the last half second or so of bass
    int fill, turn;
    double topBass = 1e-3, topHigh = 1e-3, before, wait, sent, kick, bassNow, highNow;

    public void Hear(byte[] data, int bytes, int channels)
    {
        for (var i = 0; i + 4 * channels <= bytes; i += 4 * channels)
        {
            float v = 0;
            for (var c = 0; c < Math.Min(channels, 2); c++) v += BitConverter.ToSingle(data, i + 4 * c);
            ring[N - Hop + fill] = v / Math.Min(channels, 2);
            if (++fill < Hop) continue;
            fill = 0;
            Look();
            Array.Copy(ring, Hop, ring, 0, N - Hop);
        }
    }

    void Look()
    {
        for (var i = 0; i < N; i++) { re[i] = ring[i] * (0.5 - 0.5 * Math.Cos(2 * Math.PI * i / (N - 1))); im[i] = 0; }
        Fourier(re, im);
        double Band(double from, double to)
        {
            double sum = 0; int a = Math.Max(1, (int)Math.Round(from * N / rate)), b = Math.Max(a, (int)Math.Round(to * N / rate));
            for (var k = a; k <= b; k++) sum += Math.Sqrt(re[k] * re[k] + im[k] * im[k]);
            return sum / (b - a + 1) / N * 4;
        }
        double bass = Band(40, 150), high = Band(3500, 11000), step = (double)Hop / rate;
        // loud and quiet songs should both fill the range, so levels are measured against the recent peak
        topBass = Math.Max(Math.Max(bass, topBass * Math.Exp(-step / 9)), 2e-3);
        topHigh = Math.Max(Math.Max(high, topHigh * Math.Exp(-step / 9)), 4e-4);
        double mean = past.Average(), spread = Math.Sqrt(past.Average(p => (p - mean) * (p - mean)));
        past[turn++ % past.Length] = bass;
        wait -= step;
        // a beat: the bass jumps well over its recent average, and is still rising
        if (wait <= 0 && bass > mean + 1.25 * spread && bass > mean * 1.25 && bass > before * 1.12 && bass > topBass * 0.32)
        {
            kick = Math.Clamp(0.35 + 0.65 * (bass - mean) / (topBass - mean + 1e-6), 0.35, 1);
            wait = 0.21;
        }
        before = bass;
        bassNow = Math.Max(bassNow, bass / topBass); highNow = Math.Max(highNow, high / topHigh);
        sent += step;
        if (sent < 0.031 && kick == 0) return;
        tell(Math.Round(bassNow * bassNow, 3), Math.Round(highNow * highNow, 3), Math.Round(kick, 2));
        sent = bassNow = highNow = kick = 0;
    }

    static void Fourier(double[] re, double[] im)
    {
        int n = re.Length;
        for (int i = 1, j = 0; i < n; i++)
        {
            var bit = n >> 1;
            for (; (j & bit) != 0; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) { (re[i], re[j]) = (re[j], re[i]); (im[i], im[j]) = (im[j], im[i]); }
        }
        for (var len = 2; len <= n; len <<= 1)
        {
            var angle = -2 * Math.PI / len;
            for (var i = 0; i < n; i += len) for (var k = 0; k < len / 2; k++)
            {
                double wr = Math.Cos(angle * k), wi = Math.Sin(angle * k);
                int a = i + k, b = a + len / 2;
                double xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
                (re[b], im[b]) = (re[a] - xr, im[a] - xi);
                re[a] += xr; im[a] += xi;
            }
        }
    }
}
