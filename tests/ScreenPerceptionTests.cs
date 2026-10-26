using System;
using System.Drawing;
using System.Collections.Generic;
internal sealed class Place
{
    public int x { get; set; }
    public int y { get; set; }
    public string kind { get; set; }
    public double? x1 { get; set; }
    public double? x2 { get; set; }
    public double? strength { get; set; }
}
internal static class ScreenPerceptionTests
{
    private static void Require(bool condition, string message)
    {
        if (!condition)
            throw new Exception(message);
    }
    private static double Mean(double[] values)
    {
        double sum = 0;
        foreach (double value in values)
            sum += value;
        return sum / values.Length;
    }
    public static void Main()
    {
        Rectangle bounds = new Rectangle(0, 0, 1600, 900);
        float[] pixels = new float[160 * 90];
        Require(ScreenPerception.DetectLines(pixels, 160, 90, bounds, Rectangle.Empty).Count == 0,
            "Flat screen must not create perches");
        for (int x = 20; x < 140; x++)
            pixels[30 * 160 + x] = 1;
        List<Place> lines = ScreenPerception.DetectLines(pixels, 160, 90, bounds, Rectangle.Empty);
        Require(lines.Count > 0 && lines[0].x2 - lines[0].x1 > 1000,
            "Long horizontal line must be detected");
        Require(
            ScreenPerception.DetectLines(pixels, 160, 90, bounds, new Rectangle(0, 200, 1600, 200))
                    .Count == 0,
            "Exclude the fly's own window");
        List<Place> occluded =
            ScreenPerception.DetectLines(pixels, 160, 90, bounds, new Rectangle(760, 270, 80, 80));
        Require(occluded.Count > 0 && occluded[0].x1 < 760 && occluded[0].x2 > 840,
            "A real line visible on both sides of the fly must remain one perch");
        bool rejected = false;
        try
        {
            ScreenPerception.DetectLines(new float[1], 160, 90, bounds, Rectangle.Empty);
        }
        catch (ArgumentException)
        {
            rejected = true;
        }
        Require(rejected, "Invalid image must be rejected");
        ScreenPerception detector = new ScreenPerception();
        using (
            Bitmap image = new Bitmap(320, 180, System.Drawing.Imaging.PixelFormat.Format32bppArgb))
        using (Graphics graphics = Graphics.FromImage(image))
        {
            graphics.Clear(Color.Black);
            detector.Analyze(image, bounds, Rectangle.Empty);
            Require(Mean(detector.Motion) == 0, "First frame must not startle");
            graphics.Clear(Color.White);
            detector.Analyze(image, bounds, Rectangle.Empty);
            Require(Mean(detector.Motion) > .9, "Screen change must create motion input");
            detector.Analyze(image, bounds, Rectangle.Empty);
            Require(Mean(detector.Motion) == 0, "Stable image must stop producing motion");
            Require(Mean(detector.Retina) > .99, "White luminance must be retained");
            ScreenPerception self = new ScreenPerception();
            graphics.Clear(Color.Black);
            self.Analyze(image, bounds, bounds);
            graphics.Clear(Color.White);
            self.Analyze(image, bounds, Rectangle.Empty);
            Require(Mean(self.Motion) == 0, "Previous fly footprint must not produce self-startle");
        }
        Console.WriteLine(
            "PASS: horizontal surfaces; flat screen; self exclusion; malformed images; temporal changes; stable frame. Synthetic images only.");
    }
}
