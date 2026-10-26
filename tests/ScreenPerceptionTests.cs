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
            ScreenPerception eyes = new ScreenPerception();
            PointF center = new PointF(800, 450);
            graphics.Clear(Color.Black);
            eyes.Analyze(image, bounds, Rectangle.Empty, center, 0);
            Require(Mean(eyes.LightOn) == 0, "First retinal frame has no ON transient");
            graphics.Clear(Color.White);
            eyes.Analyze(image, bounds, Rectangle.Empty, center, 0);
            Require(Mean(eyes.LightOn) > .9 && Mean(eyes.LightOff) == 0, "Light onset is ON only");
            eyes.Analyze(image, bounds, Rectangle.Empty, center, 0);
            Require(Mean(eyes.LightOn) == 0, "Stable retina has no ON transient");
            graphics.Clear(Color.Black);
            eyes.Analyze(image, bounds, Rectangle.Empty, center, 0);
            Require(Mean(eyes.LightOff) > .9, "Light offset creates OFF transient");
            graphics.FillRectangle(Brushes.White, 0, 0, 320, 90);
            eyes.Analyze(image, bounds, Rectangle.Empty, center, 0);
            Require(eyes.Eyes[0] > .9 && eyes.Eyes[72] < .1, "Left eye samples head-left");
            eyes.Analyze(image, bounds, Rectangle.Empty, center, Math.PI);
            Require(eyes.Eyes[0] < .1 && eyes.Eyes[72] > .9, "Eyes rotate with heading");
        }
        Console.WriteLine(
            "PASS: horizontal surfaces; flat screen; self exclusion; malformed images; temporal changes; stable frame. Synthetic images only.");
    }
}
