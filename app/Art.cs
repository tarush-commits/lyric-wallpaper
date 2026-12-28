using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;
using SkiaSharp;

namespace LyricWallpaper;

/// <summary>
/// Turns an album cover into the layers the wallpaper needs:
/// backdrop.jpg (the cover melted into a wide field of its own colours), cover.jpg (for the player card),
/// subject.webp (the artist cut out, the scene with soft edges, or the cover as a print),
/// near.webp (in a scene: whatever stands in front) and meta.json (colours and the subject's outline).
/// Pixels of the cover are only ever scaled and masked, never redrawn, so a face stays the face in the photo.
/// The one exception is lettering at the edge of a landscape without faces, which is painted over with its surroundings.
/// </summary>
static class Art
{
    public const int Version = 9;
    const int W = 1920, H = 1080, Wide = 2880, Rows = 60;
    static readonly SKSamplingOptions Smooth = new(SKCubicResampler.Mitchell), Shrink = new(SKFilterMode.Linear, SKMipmapMode.Linear);

    public sealed record Models(string Cutout, string Depth, byte[] Faces);

    /// <summary>Models may be null: the cover then still gives the backdrop, the colours and a print.</summary>
    public static void Make(SKBitmap cover, string folder, Models? models)
    {
        Directory.CreateDirectory(folder);
        using var square = Square(cover, 1080);
        using var backdrop = Backdrop(square);
        Save(square, 720, 720, Path.Combine(folder, "cover.jpg"));
        Save(backdrop, Wide, H, Path.Combine(folder, "backdrop.jpg"));
        var colours = Colours.Of(square, backdrop);

        var kind = "print";
        float[]? mask = null, depth = null;
        var faces = 0;
        SKBitmap? close = null;   // a figure from inside a frame, brought up to the bottom edge
        if (models != null)
        {
            faces = Faces(square, models.Faces);
            mask = Cutout(square, models.Cutout);
            if (Stands(mask)) kind = "figure";
            else if (Framed(square, cover, mask, models.Cutout) is { } found)
            {
                (close, mask) = found;
                kind = "figure";
                faces = Math.Max(faces, Faces(close, models.Faces));
            }
            else if (Photographic(square))
            {
                kind = "scene";
                depth = Depth(square, models.Depth);
            }
        }

        using var subject = Blank(W, H);
        var size = kind == "print" ? (int)(H * 0.62) : (int)(H * 1.06);
        var place = SKRectI.Create((W - size) / 2, kind == "print" ? (int)(H * 0.17) : 0, size, size);
        // the player card still shows the cover as it is
        using var scenery = kind == "scene" && faces == 0 ? Unlettered(square) : null;
        using (var big = Square(close ?? scenery ?? cover, size))
        {
            if (kind == "figure") Mask(big, Alpha(mask!, size, feather: false));
            if (kind == "scene") Mask(big, Edges(size, 0.17));
            using var c = new SKCanvas(subject);
            c.DrawBitmap(big, place.Left, place.Top, Smooth);
        }
        SaveWebp(subject, Path.Combine(folder, "subject.webp"));
        if (kind == "scene")
        {
            using var near = Blank(W, H);
            using var big = Square(scenery ?? cover, size);
            var front = Front(mask!, depth!);
            var alpha = Alpha(front, size, feather: false);
            var edges = Edges(size, 0.17);
            for (var i = 0; i < alpha.Length; i++) alpha[i] = (byte)(alpha[i] * edges[i] / 255);
            Mask(big, alpha);
            using (var c = new SKCanvas(near)) c.DrawBitmap(big, place.Left, place.Top, Smooth);
            SaveWebp(near, Path.Combine(folder, "near.webp"));
            using var far = DepthMap(depth!, place);
            using var data = far.Encode(SKEncodedImageFormat.Jpeg, 90);
            File.WriteAllBytes(Path.Combine(folder, "depth.jpg"), data.ToArray());
        }

        close?.Dispose();

        var outline = Outline(subject, kind == "scene" ? 150 : 110);
        var used = outline.Where(o => o != null).Select(o => o!).ToArray();
        var meta = new
        {
            version = Version, kind, depth = kind == "figure", faces, outline,
            box = new[] { used.Min(o => o[0]), used.Max(o => o[1]) },
            palette = colours,
        };
        File.WriteAllText(Path.Combine(folder, "meta.json"), JsonSerializer.Serialize(meta));
    }

    // ---------- looking at the cover ----------

    static readonly float[] Mean = [0.485f, 0.456f, 0.406f], Spread = [0.229f, 0.224f, 0.225f];

    static float[] Run(SKBitmap image, int n, Func<byte, int, float> scale, object model, string input, bool bgr = false)
    {
        using var small = Square(image, n);
        var px = small.GetPixelSpan();
        var data = new float[3 * n * n];
        for (var i = 0; i < n * n; i++)
            for (var k = 0; k < 3; k++) data[k * n * n + i] = scale(px[i * 4 + (bgr ? 2 - k : k)], k);
        using var options = new SessionOptions { EnableCpuMemArena = false, IntraOpNumThreads = Math.Max(1, Environment.ProcessorCount / 3) };
        using var session = model is byte[] b ? new InferenceSession(b, options) : new InferenceSession((string)model, options);
        using var result = session.Run([NamedOnnxValue.CreateFromTensor(input, new DenseTensor<float>(data, [1, 3, n, n]))], [session.OutputMetadata.Keys.First()]);
        return Stretch([.. result[0].AsEnumerable<float>()]);
    }

    static float[] Stretch(float[] v)
    {
        float lo = v.Min(), hi = v.Max(), span = Math.Max(hi - lo, 1e-6f);
        for (var i = 0; i < v.Length; i++) v[i] = (v[i] - lo) / span;
        return v;
    }

    const int CutSize = 1024, DepthSize = 518;
    static float[] Cutout(SKBitmap im, string model) => Run(im, CutSize, (v, _) => v / 255f - 0.5f, model, "input_image");
    static float[] Depth(SKBitmap im, string model) => Run(im, DepthSize, (v, k) => (v / 255f - Mean[k]) / Spread[k], model, "l_x_");

    /// <summary>How many faces YuNet finds.</summary>
    static int Faces(SKBitmap image, byte[] model)
    {
        const int n = 640;
        using var small = Square(image, n);
        var px = small.GetPixelSpan();
        var data = new float[3 * n * n];
        for (var i = 0; i < n * n; i++) for (var k = 0; k < 3; k++) data[k * n * n + i] = px[i * 4 + 2 - k];
        using var session = new InferenceSession(model);
        using var result = session.Run([NamedOnnxValue.CreateFromTensor("input", new DenseTensor<float>(data, [1, 3, n, n]))]);
        var by = result.ToDictionary(r => r.Name, r => r.AsEnumerable<float>().ToArray());
        var found = new List<(float Score, SKRect Box)>();
        foreach (var step in new[] { 8, 16, 32 })
        {
            float[] c = by[$"cls_{step}"], o = by[$"obj_{step}"], b = by[$"bbox_{step}"];
            for (var i = 0; i < c.Length; i++)
            {
                var score = MathF.Sqrt(Math.Clamp(c[i], 0, 1) * Math.Clamp(o[i], 0, 1));
                if (score < 0.55f) continue;
                float x = (i % (n / step) + b[i * 4]) * step, y = (i / (n / step) + b[i * 4 + 1]) * step;
                float w = MathF.Exp(b[i * 4 + 2]) * step, h = MathF.Exp(b[i * 4 + 3]) * step;
                found.Add((score, SKRect.Create(x - w / 2, y - h / 2, w, h)));
            }
        }
        var kept = new List<SKRect>();
        foreach (var (_, box) in found.OrderByDescending(f => f.Score))
            if (!kept.Any(k => SKRect.Intersect(k, box) is var s && s.Width * s.Height > 0.3 * Math.Min(k.Width * k.Height, box.Width * box.Height))) kept.Add(box);
        return kept.Count;
    }

    /// <summary>A cutout is worth using when it is a good part of the cover and stands on the bottom edge.</summary>
    static bool Stands(float[] mask)
    {
        const int n = CutSize;
        double area = 0, unsure = 0; int left = 0, right = 0, top = 0, floor = 0;
        for (var y = 0; y < n; y++) for (var x = 0; x < n; x++)
        {
            var v = mask[y * n + x];
            if (v > 0.15 && v < 0.85) unsure++;
            if (v < 0.5) continue;
            area++;
            if (x < 6) left++; if (x >= n - 6) right++; if (y < 6) top++; if (y >= n - 24) floor++;
        }
        area /= n * n; unsure /= n * n;
        return area is > 0.09 and < 0.72 && unsure < area * 0.35 && Math.Max(left, right) < 6 * n * 0.5 && top < 6 * n * 0.4 && floor > 24 * n * 0.12;
    }

    /// <summary>
    /// A figure in a picture with a border around it ends in a straight line above the cover's bottom edge.
    /// The cover is then cropped to stand on that line, and the figure is cut out of the crop.
    /// </summary>
    static (SKBitmap Close, float[] Mask)? Framed(SKBitmap square, SKBitmap cover, float[] mask, string model)
    {
        if (Closer(square, cover, mask, model) is { } found) return found;
        // without film grain and hairlines the figure's own edge often shows better
        using var soft = Square(square, 320);
        return Closer(square, cover, Cutout(soft, model), model);
    }

    static (SKBitmap Close, float[] Mask)? Closer(SKBitmap square, SKBitmap cover, float[] mask, string model)
    {
        const int n = CutSize, slack = 4, thin = 14;
        // the lines of a frame are often taken along with the figure: anything thinner than this doesn't count here
        var solid = new bool[n * n];
        for (var y = 0; y < n; y++) for (int x = 0, run = 0; x <= n; x++)
        {
            if (x < n && mask[y * n + x] > 0.5) { run++; continue; }
            if (run >= thin) Array.Fill(solid, true, y * n + x - run, run);
            run = 0;
        }
        for (var x = 0; x < n; x++) for (int y = 0, run = 0; y <= n; y++)
        {
            if (y < n && solid[y * n + x]) { run++; continue; }
            if (run < thin) for (var k = y - run; k < y; k++) solid[k * n + x] = false;
            run = 0;
        }
        int[] low = new int[n], high = new int[n];
        for (var x = 0; x < n; x++)
        {
            low[x] = high[x] = -1;
            for (var y = 0; y < n; y++) if (solid[y * n + x]) { if (high[x] < 0) high[x] = y; low[x] = y; }
        }
        var columns = Enumerable.Range(0, n).Where(x => low[x] >= 0).ToArray();
        if (columns.Length < n * 0.15) return null;
        int floor = columns.Max(x => low[x]), top = columns.Min(x => high[x]), left = columns[0], right = columns[^1], tall = floor - top;
        if (floor >= n - 24 || tall < n * 0.3 || left < 6 || right >= n - 6) return null;
        // straight at the bottom, but not at the top as well: that would be a box, a photo or lettering
        if (columns.Count(x => low[x] >= floor - slack) < Math.Max(columns.Length * 0.35, n * 0.1)) return null;
        if (columns.Count(x => high[x] <= top + slack * 2) > columns.Length * 0.35) return null;

        // With room around it, and on a soft copy without film grain, the whole figure is found best. A few ways are tried.
        var middle = (left + right) / 2f;
        var wide = SKRect.Empty;
        float[]? better = null;
        foreach (var (sharp, space, cut) in new[] { (480, 1.9f, 5), (320, 1.9f, 6), (480, 1.6f, 6), (720, 1.6f, 6) })
        {
            var end = floor - cut;
            var room = Math.Min(Math.Max(tall * space, (right - left) * 1.3f), end);
            wide = SKRect.Create(Math.Clamp(middle - room / 2, 0, n - room), end - room, room, room);
            using var copy = Square(square, sharp);
            using var around = Part(copy, wide, n, CutSize);
            better = Cutout(around, model);
            if (Stands(better)) break;
            better = null;
        }
        if (better == null) return null;

        var side = Math.Max(tall * 1.1f, (right - left) * 1.1f);
        var tight = SKRect.Create(middle - side / 2, wide.Bottom - side, side, side);
        var final = new float[n * n];
        for (var y = 0; y < n; y++) for (var x = 0; x < n; x++)
        {
            float fx = (tight.Left + (x + 0.5f) * side / n - wide.Left) * n / wide.Width - 0.5f, fy = (tight.Top + (y + 0.5f) * side / n - wide.Top) * n / wide.Width - 0.5f;
            if (fx < 0 || fy < 0 || fx > n - 1) continue;
            fy = Math.Min(fy, n - 1);
            int x0 = Math.Min((int)fx, n - 2), y0 = Math.Min((int)fy, n - 2); float tx = fx - x0, ty = fy - y0;
            final[y * n + x] = (better[y0 * n + x0] * (1 - tx) + better[y0 * n + x0 + 1] * tx) * (1 - ty) + (better[(y0 + 1) * n + x0] * (1 - tx) + better[(y0 + 1) * n + x0 + 1] * tx) * ty;
        }
        return (Part(cover, tight, n, 1200), final);
    }

    /// <summary>A part of the cover's middle square, given in units of n to a side.</summary>
    static SKBitmap Part(SKBitmap from, SKRect part, int n, int size)
    {
        var side = Math.Min(from.Width, from.Height);
        float left = (from.Width - side) / 2f, top = (from.Height - side) / 2f, by = side / (float)n, scale = size / (part.Width * by);
        var to = Blank(size, size);
        using var c = new SKCanvas(to);
        using var im = SKImage.FromBitmap(from);
        c.Scale(scale);
        c.Translate(-left - part.Left * by, -top - part.Top * by);
        c.DrawImage(im, 0, 0, scale < 0.67f ? Shrink : Smooth);
        return to;
    }

    /// <summary>Photos have many shades; drawn covers have a few flat ones.</summary>
    static bool Photographic(SKBitmap square)
    {
        using var small = Square(square, 160);
        var px = small.GetPixelSpan();
        var bins = new int[4096];
        for (var i = 0; i < px.Length; i += 4) bins[px[i] >> 4 << 8 | px[i + 1] >> 4 << 4 | px[i + 2] >> 4]++;
        return bins.Count(b => b > 4) > 110;
    }

    /// <summary>What stands in front in a scene: the clear subject, and anything nearer than the ground around it.</summary>
    static float[] Front(float[] mask, float[] depth)
    {
        const int n = DepthSize;
        var front = new float[CutSize * CutSize];
        var middle = new float[n];
        var row = new float[n];
        for (var y = 0; y < n; y++) { Array.Copy(depth, y * n, row, 0, n); Array.Sort(row); middle[y] = row[n / 2]; }
        for (var y = 0; y < CutSize; y++) for (var x = 0; x < CutSize; x++)
        {
            int dy = y * n / CutSize, dx = x * n / CutSize;
            var above = Math.Clamp((depth[dy * n + dx] - middle[dy] - 0.14f) / 0.08f, 0, 1);
            front[y * CutSize + x] = Math.Max(mask[y * CutSize + x], above);
        }
        return front;
    }

    // ---------- making the layers ----------

    /// <summary>
    /// A landscape without the titles and labels printed along its top and bottom edge, which the screen would cut through.
    /// Only small, hard-edged things that stand alone on calm ground there are taken out, and the ground is grown over them.
    /// </summary>
    static SKBitmap Unlettered(SKBitmap square)
    {
        const int n = 360, reach = 5;
        using var small = Square(square, n);
        using var soft = Blank(n, n);
        using (var c = new SKCanvas(soft))
        using (var blur = SKImageFilter.CreateBlur(9, 9, SKShaderTileMode.Clamp))
        using (var p = new SKPaint { ImageFilter = blur }) c.DrawBitmap(small, 0, 0, Smooth, p);
        var px = small.GetPixelSpan(); var calm = soft.GetPixelSpan();
        static float Light(ReadOnlySpan<byte> p, int i) => (0.299f * p[i * 4] + 0.587f * p[i * 4 + 1] + 0.114f * p[i * 4 + 2]) / 255;

        // whatever stands out from its surroundings, with letters of a word joined together
        var hard = new bool[n * n];
        for (var y = 0; y < n; y++) for (var x = 0; x < n; x++)
            if (Math.Abs(Light(px, y * n + x) - Light(calm, y * n + x)) > 0.13f)
                for (var v = Math.Max(0, y - reach); v <= Math.Min(n - 1, y + reach); v++) for (var u = Math.Max(0, x - reach); u <= Math.Min(n - 1, x + reach); u++) hard[v * n + u] = true;

        var seen = new bool[n * n];
        var gone = new bool[n * n];
        var any = false;
        for (var start = 0; start < n * n; start++)
        {
            if (!hard[start] || seen[start]) continue;
            var part = new List<int> { start };
            seen[start] = true;
            int l = n, t = n, r = 0, b = 0;
            for (var k = 0; k < part.Count; k++)
            {
                int i = part[k], x = i % n, y = i / n;
                l = Math.Min(l, x); r = Math.Max(r, x); t = Math.Min(t, y); b = Math.Max(b, y);
                foreach (var (u, v) in new[] { (x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1) })
                    if (u >= 0 && v >= 0 && u < n && v < n && hard[v * n + u] && !seen[v * n + u]) { seen[v * n + u] = true; part.Add(v * n + u); }
            }
            var edge = b < n * 0.2 || t > n * 0.8;
            if (!edge || b - t > n * 0.19 || r - l < n * 0.05 || r - l > n * 0.85) continue;
            // the ground right around it
            var ring = new List<float>();
            for (var y = Math.Max(0, t - 4); y <= Math.Min(n - 1, b + 4); y++) for (var x = Math.Max(0, l - 4); x <= Math.Min(n - 1, r + 4); x++)
                if ((y < t || y > b || x < l || x > r) && !hard[y * n + x]) ring.Add(Light(px, y * n + x));
            if (ring.Count < 20) continue;
            var mean = ring.Average();
            if (Math.Sqrt(ring.Average(v => (v - mean) * (v - mean))) > 0.12) continue;
            foreach (var i in part) gone[i] = true;
            any = true;
        }
        if (!any) return square.Copy();

        // heat flowing in from the rim: the hole settles into a smooth blend of what surrounds it
        var ground = new float[n * n * 3];
        for (var i = 0; i < n * n; i++) for (var k = 0; k < 3; k++) ground[i * 3 + k] = px[i * 4 + k];
        var hole = Enumerable.Range(0, n * n).Where(i => gone[i]).ToArray();
        foreach (var i in hole) for (var k = 0; k < 3; k++) ground[i * 3 + k] = calm[i * 4 + k];
        for (var pass = 0; pass < 900; pass++) foreach (var i in pass % 2 == 0 ? hole : hole.Reverse())
        {
            int x = i % n, y = i / n;
            for (var k = 0; k < 3; k++)
            {
                float sum = 0; var of = 0;
                if (x > 0) { sum += ground[(i - 1) * 3 + k]; of++; }
                if (x < n - 1) { sum += ground[(i + 1) * 3 + k]; of++; }
                if (y > 0) { sum += ground[(i - n) * 3 + k]; of++; }
                if (y < n - 1) { sum += ground[(i + n) * 3 + k]; of++; }
                ground[i * 3 + k] = sum / of;
            }
        }
        using var patch = Blank(n, n);
        var to = patch.GetPixelSpan();
        var dice = new Random(3);
        foreach (var i in hole)
        {
            for (var k = 0; k < 3; k++) to[i * 4 + k] = (byte)Math.Clamp(ground[i * 3 + k] + dice.Next(-2, 3), 0, 255);
            to[i * 4 + 3] = 255;
        }
        var clean = square.Copy();
        using (var c = new SKCanvas(clean))
        using (var im = SKImage.FromBitmap(patch))
        using (var feather = SKImageFilter.CreateBlur(1.5f, 1.5f))
        using (var p = new SKPaint { ImageFilter = feather })
            c.DrawImage(im, SKRect.Create(n, n), SKRect.Create(square.Width, square.Height), Smooth, p);
        return clean;
    }

    static SKBitmap Blank(int w, int h)
    {
        var b = new SKBitmap(new SKImageInfo(w, h, SKColorType.Rgba8888, SKAlphaType.Premul));
        b.Erase(SKColors.Transparent);
        return b;
    }

    static SKBitmap Square(SKBitmap from, int size)
    {
        var to = Blank(size, size);
        var side = Math.Min(from.Width, from.Height);
        var crop = SKRect.Create((from.Width - side) / 2f, (from.Height - side) / 2f, side, side);
        using var c = new SKCanvas(to);
        using var im = SKImage.FromBitmap(from);
        c.DrawImage(im, crop, SKRect.Create(size, size), side > size * 1.5 ? Shrink : Smooth);
        return to;
    }

    static SKBitmap Backdrop(SKBitmap square)
    {
        // The outer columns carry on past the cover, and a strong blur melts them together.
        const int h = 108, w = h * Wide / H, reach = 60;
        using var small = Square(square, h);
        var src = small.GetPixelSpan();
        using var field = Blank(w + 2 * reach, h + 2 * reach);
        var dst = field.GetPixelSpan();
        for (var y = 0; y < field.Height; y++) for (var x = 0; x < field.Width; x++)
        {
            int sy = Math.Clamp(y - reach, 0, h - 1), sx = Math.Clamp(x - reach - (w - h) / 2, 0, h - 1);
            src.Slice((sy * h + sx) * 4, 4).CopyTo(dst[((y * field.Width + x) * 4)..]);
        }
        using var soft = Blank(field.Width, field.Height);
        using (var c = new SKCanvas(soft))
        using (var blur = SKImageFilter.CreateBlur(15, 15))
        using (var p = new SKPaint { ImageFilter = blur }) c.DrawBitmap(field, 0, 0, Smooth, p);
        var big = Blank(Wide, H);
        using (var c = new SKCanvas(big))
        using (var im = SKImage.FromBitmap(soft))
            c.DrawImage(im, SKRect.Create(reach, reach, w, h), SKRect.Create(Wide, H), Smooth);
        // a little noise stops banding
        var px = big.GetPixelSpan();
        var dice = new Random(1);
        for (var i = 0; i < px.Length; i += 4)
        {
            var d = dice.Next(-2, 3);
            for (var k = 0; k < 3; k++) px[i + k] = (byte)Math.Clamp(px[i + k] + d, 0, 255);
            px[i + 3] = 255;
        }
        return big;
    }

    /// <summary>The mask at a new size, firmed up, and faded out where the cover's side edge cuts the figure.</summary>
    static byte[] Alpha(float[] mask, int size, bool feather)
    {
        const int n = CutSize;
        var a = new byte[size * size];
        bool left = Enumerable.Range(0, n).Count(y => mask[y * n + 2] > 0.5) > n * 0.01, right = Enumerable.Range(0, n).Count(y => mask[y * n + n - 3] > 0.5) > n * 0.01;
        for (var y = 0; y < size; y++) for (var x = 0; x < size; x++)
        {
            float fy = Math.Clamp((y + 0.5f) * n / size - 0.5f, 0, n - 1.001f), fx = Math.Clamp((x + 0.5f) * n / size - 0.5f, 0, n - 1.001f);
            int y0 = (int)fy, x0 = (int)fx; float ty = fy - y0, tx = fx - x0;
            var v = (mask[y0 * n + x0] * (1 - tx) + mask[y0 * n + x0 + 1] * tx) * (1 - ty) + (mask[(y0 + 1) * n + x0] * (1 - tx) + mask[(y0 + 1) * n + x0 + 1] * tx) * ty;
            v = Ease((v - 0.28f) / 0.5f);   // a touch tighter than the raw mask, so no fringe of the old background
            if (left || feather) v *= Ease(x / (size * 0.09f));
            if (right || feather) v *= Ease((size - 1 - x) / (size * 0.09f));
            a[y * size + x] = (byte)(v * 255);
        }
        return a;
    }

    static byte[] Edges(int size, double soft)
    {
        var a = new byte[size * size];
        for (var x = 0; x < size; x++)
        {
            var v = (byte)(255 * Ease((float)(Math.Min(x, size - 1 - x) / (size * soft))));
            for (var y = 0; y < size; y++) a[y * size + x] = v;
        }
        return a;
    }

    static float Ease(float t) { t = Math.Clamp(t, 0, 1); return t * t * (3 - 2 * t); }

    static void Mask(SKBitmap im, byte[] alpha)
    {
        var px = im.GetPixelSpan();
        for (var i = 0; i < alpha.Length; i++)
        {
            for (var k = 0; k < 3; k++) px[i * 4 + k] = (byte)((px[i * 4 + k] * alpha[i] + 127) / 255);   // premultiplied
            px[i * 4 + 3] = alpha[i];
        }
    }

    /// <summary>Near is bright. A little blur keeps the edges from tearing when the scene moves.</summary>
    static SKBitmap DepthMap(float[] depth, SKRectI place)
    {
        const int n = DepthSize;
        using var small = Blank(n, n);
        var px = small.GetPixelSpan();
        for (var i = 0; i < depth.Length; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = (byte)(depth[i] * 255); px[i * 4 + 3] = 255; }
        var map = Blank(W / 2, H / 2);
        map.Erase(SKColors.Black);
        using var c = new SKCanvas(map);
        using var im = SKImage.FromBitmap(small);
        using var blur = SKImageFilter.CreateBlur(2.2f, 2.2f, SKShaderTileMode.Clamp);
        using var p = new SKPaint { ImageFilter = blur };
        c.DrawImage(im, SKRect.Create(place.Left / 2f, place.Top / 2f, place.Width / 2f, place.Height / 2f), new SKSamplingOptions(SKFilterMode.Linear), p);
        return map;
    }

    static double[]?[] Outline(SKBitmap subject, int solid)
    {
        var px = subject.GetPixelSpan();
        var all = new double[]?[Rows];
        for (var r = 0; r < Rows; r++)
        {
            int lo = W, hi = -1;
            for (var y = r * H / Rows; y < (r + 1) * H / Rows; y += 3) for (var x = 0; x < W; x++)
                if (px[(y * W + x) * 4 + 3] > solid) { lo = Math.Min(lo, x); hi = Math.Max(hi, x); }
            if (hi >= 0) all[r] = [Math.Round(lo / (double)W, 4), Math.Round((hi + 1) / (double)W, 4)];
        }
        return all;
    }

    static void Save(SKBitmap b, int w, int h, string file)
    {
        using var sized = b.Width == w ? b.Copy() : Square(b, w);
        using var data = sized.Encode(SKEncodedImageFormat.Jpeg, 93);
        File.WriteAllBytes(file, data.ToArray());
    }

    static void SaveWebp(SKBitmap b, string file)
    {
        using var data = b.Encode(SKEncodedImageFormat.Webp, 92);
        File.WriteAllBytes(file, data.ToArray());
    }

    /// <summary>How different two covers look, 0 to 1.</summary>
    /// <summary>A browser without a cover to show hands over its own icon. That one has see-through or empty corners
    /// around a shape in the middle, and hardly more colours than a sign; a cover fills its square.</summary>
    public static bool IsIcon(SKBitmap b)
    {
        using var small = new SKBitmap(new SKImageInfo(48, 48, SKColorType.Rgba8888, SKAlphaType.Unpremul));
        using (var c = new SKCanvas(small)) { c.Clear(SKColors.Transparent); using var im = SKImage.FromBitmap(b); c.DrawImage(im, new SKRect(0, 0, 48, 48), Shrink); }
        int clear = 0, empty = 0, brave = 0, white = 0;
        for (var y = 0; y < 48; y++)
            for (var x = 0; x < 48; x++)
            {
                var p = small.GetPixel(x, y);
                if (p.Alpha < 128) { clear++; continue; }
                if (p.Red > 215 && p.Green is > 25 and < 125 && p.Blue < 70) brave++;
                if (p.Red > 225 && p.Green > 225 && p.Blue > 225) white++;
                if (Math.Min(x, 47 - x) < 5 && Math.Min(y, 47 - y) < 5 && Math.Max(p.Red, Math.Max(p.Green, p.Blue)) < 14) empty++;
            }
        const int all = 48 * 48;
        // see-through at all, or the orange lion with its white face on flat black corners
        return clear > all / 50 || empty > 60 && brave > all / 5 && white > all / 12;
    }

    public static double Difference(SKBitmap a, SKBitmap b)
    {
        using var x = Square(a, 24); using var y = Square(b, 24);
        var p = x.GetPixelSpan(); var q = y.GetPixelSpan();
        double sum = 0;
        for (var i = 0; i < p.Length; i++) if (i % 4 < 3) sum += Math.Abs(p[i] - q[i]);
        return sum / (24 * 24 * 3 * 255);
    }
}

/// <summary>The cover's own colours, sorted into the jobs the page has for them.</summary>
sealed class Colours
{
    public int[] @base { get; init; } = []; public int[] deep { get; init; } = []; public int[] light { get; init; } = [];
    public int[] accent { get; init; } = []; public int[] ink { get; init; } = []; public bool dark { get; init; }

    public static Colours Of(SKBitmap cover, SKBitmap backdrop)
    {
        using var small = new SKBitmap(new SKImageInfo(96, 96, SKColorType.Rgba8888, SKAlphaType.Premul));
        using (var im = SKImage.FromBitmap(cover)) using (var c = new SKCanvas(small))
            c.DrawImage(im, SKRect.Create(96, 96), new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
        var found = Group(small.GetPixelSpan());
        double total = found.Sum(f => f.N);

        // the average behind the words, on both sides of the subject
        var px = backdrop.GetPixelSpan();
        var sum = new double[3]; var n = 0;
        for (var y = 0; y < backdrop.Height; y += 8) for (var x = (int)(backdrop.Width * 0.66); x < backdrop.Width * 0.92; x += 8, n++)
            for (var k = 0; k < 3; k++) sum[k] += px[(y * backdrop.Width + x) * 4 + k];
        int[] ground = [.. sum.Select(s => (int)(s / n))];

        var byLight = found.Select(f => f.C).OrderBy(Luminance).ToArray();
        int[] deep = byLight[0], light = byLight[^1], paper = [255, 252, 246];
        if (Luminance(deep) > 0.02) deep = Shift(deep, [0, 0, 0], 0.35);
        if (Luminance(light) < 0.55) light = Shift(light, paper, 0.7);
        var accent = found.MaxBy(f => Saturation(f.C) * (0.35 + f.C.Max() / 255.0) * (0.3 + f.C.Zip(ground, (a, b) => Math.Abs(a - b)).Sum() / 765.0) * Math.Min(1, 0.4 + f.N / total * 6)).C;
        var dark = Luminance(ground) < 0.2;
        // words take the strongest colour of the cover that still reads after the least change
        var ink = dark ? light : deep; var best = 0.0;
        foreach (var (count, c) in found)
        {
            var (shade, moved) = Readable(c, ground, dark ? 6 : 4.5);
            var worth = (Saturation(shade) + 0.12) * (1 - moved) * Math.Min(1, 0.5 + count / total * 5) * (dark ? shade.Max() / 255.0 : 0.4 + shade.Max() / 255.0);
            if (worth > best) (best, ink) = (worth, shade);
        }
        return new() { @base = ground, deep = deep, light = light, accent = accent, ink = ink, dark = dark };
    }

    static List<(int N, int[] C)> Group(Span<byte> px)
    {
        const int k = 10;
        var points = new double[px.Length / 4][];
        for (var i = 0; i < points.Length; i++) points[i] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
        double Off(double[] a, double[] b) { double x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return x * x + y * y + z * z; }
        // start from colours far apart, so a small bright detail gets a group of its own
        var centres = new List<double[]> { points[points.Length / 2] };
        var near = points.Select(p => Off(p, centres[0])).ToArray();
        while (centres.Count < k)
        {
            var far = Array.IndexOf(near, near.Max());
            centres.Add(points[far]);
            for (var i = 0; i < points.Length; i++) near[i] = Math.Min(near[i], Off(points[i], points[far]));
        }
        var count = new int[k];
        for (var pass = 0; pass < 10; pass++)
        {
            var sum = new double[k, 3]; count = new int[k];
            foreach (var p in points)
            {
                var best = 0; for (var j = 1; j < k; j++) if (Off(p, centres[j]) < Off(p, centres[best])) best = j;
                count[best]++; for (var c = 0; c < 3; c++) sum[best, c] += p[c];
            }
            for (var j = 0; j < k; j++) if (count[j] > 0) centres[j] = [sum[j, 0] / count[j], sum[j, 1] / count[j], sum[j, 2] / count[j]];
        }
        return [.. Enumerable.Range(0, k).Where(j => count[j] > points.Length / 300).Select(j => (count[j], centres[j].Select(v => (int)Math.Round(v)).ToArray()))];
    }

    static double Luminance(int[] c)
    {
        double L(int v) { var x = v / 255.0; return x <= 0.04045 ? x / 12.92 : Math.Pow((x + 0.055) / 1.055, 2.4); }
        return 0.2126 * L(c[0]) + 0.7152 * L(c[1]) + 0.0722 * L(c[2]);
    }
    static double Contrast(int[] a, int[] b) { double x = Luminance(a), y = Luminance(b); return (Math.Max(x, y) + 0.05) / (Math.Min(x, y) + 0.05); }
    static double Saturation(int[] c) => c.Max() == 0 ? 0 : (c.Max() - c.Min()) / (double)c.Max();
    static int[] Shift(int[] c, int[] to, double t) => [.. c.Zip(to, (a, b) => (int)Math.Round(a + (b - a) * t))];
    static (int[] Colour, double Moved) Readable(int[] c, int[] on, double ratio)
    {
        int[] to = Luminance(on) < 0.2 ? [255, 252, 246] : [12, 11, 12];
        for (var i = 0; i <= 20; i++) { var s = Shift(c, to, i / 20.0); if (Contrast(s, on) >= ratio) return (s, i / 20.0); }
        return (to, 1);
    }
}
