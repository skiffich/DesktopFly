using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

// Image features only: no OCR, text strings, screenshots on disk, or external service.
internal sealed class ScreenPerception
{
    private const int Width = 320, Height = 180;
    private float[] previous;
    private Rectangle previousExcluded;
    private double[] previousEyes;
    public double[] Eyes { get; private set; }
    public double[] LightOn { get; private set; }
    public double[] LightOff { get; private set; }
    public double[] Retina { get; private set; }
    public double[] Motion { get; private set; }
    public List<Place> Surfaces { get; private set; }
    public ScreenPerception()
    {
        Retina = new double[144];
        Eyes = new double[144];
        LightOn = new double[144];
        LightOff = new double[144];
        Motion = new double[144];
        Surfaces = new List<Place>();
    }

    public void Analyze(Bitmap thumbnail, Rectangle screen, Rectangle excluded,
        PointF eyePosition = default(PointF), double heading = 0)
    {
        if (thumbnail.Width != Width || thumbnail.Height != Height)
            throw new ArgumentException("Expected 320x180 analysis image");
        float[] luminance = new float[Width * Height];
        BitmapData data = thumbnail.LockBits(new Rectangle(0, 0, Width, Height),
            ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        try
        {
            byte[] bytes = new byte[Math.Abs(data.Stride) * Height];
            Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
            for (int y = 0; y < Height; y++)
                for (int x = 0; x < Width; x++)
                {
                    int offset = y * data.Stride + x * 4;
                    luminance[y * Width + x] =
                        (float)((bytes[offset + 2] * .2126 + bytes[offset + 1] * .7152 +
                            bytes[offset] * .0722) /
                            255.0);
                }
        }
        finally
        {
            thumbnail.UnlockBits(data);
        }
        double[] retina = new double[144], motion = new double[144];
        int[] counts = new int[144];
        for (int y = 0; y < Height; y++)
            for (int x = 0; x < Width; x++)
            {
                int cell = (y / 20) * 16 + x / 20, index = y * Width + x;
                int worldX = screen.Left + x * screen.Width / Width,
                    worldY = screen.Top + y * screen.Height / Height;
                bool self =
                    excluded.Contains(worldX, worldY) || previousExcluded.Contains(worldX, worldY);
                retina[cell] += luminance[index];
                counts[cell]++;
                if (previous != null && !self)
                    motion[cell] += Math.Abs(luminance[index] - previous[index]);
            }
        for (int i = 0; i < 144; i++)
        {
            retina[i] /= counts[i];
            motion[i] = Math.Min(1, motion[i] / counts[i] * 2);
        }
        Retina = retina;
        Motion = motion;
        SampleEyes(luminance, screen, excluded, eyePosition, heading);
        previous = luminance;
        previousExcluded = excluded;
        Surfaces = DetectLines(luminance, Width, Height, screen, excluded);
    }

    // Two head-relative fans: 8 angles x 9 logarithmic distances per eye.
    // A desktop projection, not a reconstruction of physical ommatidia.
    private void SampleEyes(float[] image, Rectangle screen, Rectangle excluded,
        PointF position, double heading)
    {
        double[] eyes = new double[144], on = new double[144], off = new double[144];
        for (int i = 0; i < eyes.Length; i++)
        {
            int eye = i / 72, column = i % 8, row = i % 72 / 8;
            double direction = heading + (eye == 0 ? -.9 : .9) + ((column + .5) / 8 - .5) * 1.8;
            double distance = 55 * Math.Pow(11, (row + .5) / 9);
            double worldX = position.X + Math.Cos(direction) * distance,
                worldY = position.Y + Math.Sin(direction) * distance;
            if (screen.Contains((int)worldX, (int)worldY) && !excluded.Contains((int)worldX, (int)worldY))
            {
                double x = Math.Max(0, Math.Min(Width - 1.001, (worldX - screen.Left) / screen.Width * Width)),
                    y = Math.Max(0, Math.Min(Height - 1.001, (worldY - screen.Top) / screen.Height * Height));
                int ix = (int)x, iy = (int)y;
                double fx = x - ix, fy = y - iy;
                eyes[i] = Math.Round(
                    image[iy * Width + ix] * (1 - fx) * (1 - fy) +
                    image[iy * Width + ix + 1] * fx * (1 - fy) +
                    image[(iy + 1) * Width + ix] * (1 - fx) * fy +
                    image[(iy + 1) * Width + ix + 1] * fx * fy, 3);
            }
            if (previousEyes != null)
            {
                double change = eyes[i] - previousEyes[i];
                on[i] = Math.Round(Math.Max(0, change), 3);
                off[i] = Math.Round(Math.Max(0, -change), 3);
            }
        }
        Eyes = eyes;
        LightOn = on;
        LightOff = off;
        previousEyes = eyes;
    }

    public static List<Place> DetectLines(
        float[] luminance, int width, int height, Rectangle screen, Rectangle excluded)
    {
        if (luminance == null || luminance.Length != width * height || width < 3 || height < 3)
            throw new ArgumentException("Invalid luminance image");
        List<Place> candidates = new List<Place>();
        for (int y = 2; y < height - 2; y++)
        {
            int start = -1, hits = 0, gap = 0, occluded = 0, gapOccluded = 0;
            for (int x = 1; x < width; x++)
            {
                int sampleX = screen.Left + x * screen.Width / width,
                    sampleY = screen.Top + (y + 1) * screen.Height / height;
                bool self = excluded.Contains(sampleX, sampleY);
                bool edge = !self && x < width - 1 &&
                    Math.Abs(luminance[y * width + x] - luminance[(y + 1) * width + x]) > .075;
                if (edge)
                {
                    if (start < 0)
                        start = x;
                    hits++;
                    gap = gapOccluded = 0;
                }
                else if (start >= 0)
                {
                    gap++;
                    if (self)
                    {
                        occluded++;
                        gapOccluded++;
                    }
                }
                int allowedGap = gapOccluded > 0
                    ? Math.Max(
                          3, (int)Math.Ceiling(excluded.Width * (double)width / screen.Width) + 3)
                    : 3;
                if (start >= 0 && (gap > allowedGap || x == width - 1))
                {
                    int end = x - gap, span = end - start;
                    if (span >= 10 && hits >= 6 && hits >= span * .32)
                    {
                        int x1 = screen.Left + start * screen.Width / width,
                            x2 = screen.Left + end * screen.Width / width;
                        int worldY = screen.Top + (y + 1) * screen.Height / height;
                        int center = (x1 + x2) / 2;
                        if (worldY >= screen.Top + 64 && worldY < screen.Bottom - 50)
                            candidates.Add(new Place
                            {
                                x = center,
                                y = worldY,
                                x1 = x1,
                                x2 = x2,
                                kind = "visual-line",
                                strength =
                                    Math.Min(1.0, hits / (double)Math.Max(1, span - occluded))
                            });
                    }
                    start = -1;
                    hits = gap = occluded = gapOccluded = 0;
                }
            }
        }
        candidates.Sort(delegate (Place a, Place b)
        {
            return b.strength.GetValueOrDefault().CompareTo(a.strength.GetValueOrDefault());
        });
        List<Place> selected = new List<Place>();
        foreach (Place place in candidates)
        {
            bool duplicate = false;
            foreach (Place other in selected)
                if (Math.Abs(place.y - other.y) < 14 &&
                    Math.Min(place.x2.Value, other.x2.Value) >
                        Math.Max(place.x1.Value, other.x1.Value))
                {
                    duplicate = true;
                    break;
                }
            if (!duplicate)
                selected.Add(place);
            if (selected.Count == 40)
                break;
        }
        return selected;
    }
}
