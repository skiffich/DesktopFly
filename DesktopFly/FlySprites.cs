using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

// The supplied transparent atlas supplies the body and hit poses. Moving appendages
// are separate layers, so their motion never rescales or jumps the body artwork.
public sealed class FlySprites : IDisposable
{
    public const int WindowSize = 80;
    public const int Center = WindowSize / 2;
    public const string FileName = "Спрайт-лист мультяшних фруктових мушок.png";
    private const float Scale = 64f / 330f;
    private readonly Bitmap atlas, airborneBody, standingBody;
    private readonly Rectangle[] death = { new Rectangle(200, 995, 290, 240),
        new Rectangle(490, 1005, 280, 235), new Rectangle(770, 1030, 320, 210) };
    private readonly Point[] deathPivots = { new Point(350, 1110), new Point(625, 1130),
        new Point(925, 1140) };

    public FlySprites(string assetsDirectory)
    {
        using (Bitmap source = new Bitmap(Path.Combine(assetsDirectory, FileName)))
        {
            if (source.Width != 1254 || source.Height != 1254)
                throw new InvalidDataException("Expected the transparent 1254 x 1254 atlas.");
            atlas = new Bitmap(source);
        }
        airborneBody = Body(new Rectangle(80, 50, 310, 225), new Point(240, 160),
            new Point[] { new Point(215, 69), new Point(240, 85), new Point(269, 67),
                new Point(273, 91), new Point(286, 116), new Point(280, 136), new Point(266, 152),
                new Point(269, 181), new Point(261, 214), new Point(246, 243), new Point(235, 244),
                new Point(219, 222), new Point(210, 193), new Point(213, 163), new Point(203, 138),
                new Point(201, 112), new Point(215, 91) });
        standingBody = Body(new Rectangle(95, 285, 270, 210), new Point(235, 390),
            new Point[] { new Point(173, 394), new Point(198, 382), new Point(225, 371),
                new Point(244, 354), new Point(266, 350), new Point(289, 358), new Point(310, 354),
                new Point(331, 366), new Point(344, 389), new Point(337, 409), new Point(317, 421),
                new Point(290, 421), new Point(270, 423), new Point(246, 434), new Point(220, 434),
                new Point(192, 421), new Point(173, 411) });
    }
    private Bitmap Body(Rectangle source, Point pivot, Point[] polygon)
    {
        Bitmap body = new Bitmap(WindowSize, WindowSize, PixelFormat.Format32bppPArgb);
        using (Graphics g = Graphics.FromImage(body))
        using (GraphicsPath clip = new GraphicsPath())
        {
            PointF[] points = new PointF[polygon.Length];
            for (int i = 0; i < points.Length; i++)
                points[i] =
                    new PointF((polygon[i].X - pivot.X) * Scale, (polygon[i].Y - pivot.Y) * Scale);
            g.TranslateTransform(Center, Center);
            clip.AddPolygon(points);
            g.SetClip(clip);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            PaintFrame(g, source, pivot, 1);
        }
        return body;
    }
    private static float Wave(double value)
    {
        return (float)Math.Sin(value);
    }
    private static float Alpha(float alpha)
    {
        return Math.Max(0, Math.Min(1, alpha));
    }
    public void Draw(
        Graphics graphics, PointF center, FlyAnimation pose, double seconds, double deathSeconds)
    {
        GraphicsState saved = graphics.Save();
        try
        {
            graphics.SmoothingMode = SmoothingMode.AntiAlias;
            graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
            graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
            graphics.TranslateTransform(center.X, center.Y);
            if (deathSeconds >= 0)
            {
                DrawHit(graphics, deathSeconds, pose.Heading);
                return;
            }
            float fold = (float)pose.Fold;
            if (fold < .995f)
            {
                GraphicsState air = graphics.Save();
                graphics.RotateTransform((float)((pose.Heading + Math.PI / 2) * 180 / Math.PI));
                float alpha = 1 - fold;
                for (int side = -1; side <= 1; side += 2)
                {
                    Wing(graphics, side, seconds - .012, alpha * .14f, fold);
                    Wing(graphics, side, seconds, alpha, fold);
                }
                using (Pen leg = new Pen(Color.FromArgb((int)(alpha * 190), 71, 44, 28), 1.1f))
                    for (int side = -1; side <= 1; side += 2)
                        for (int i = 0; i < 3; i++)
                            graphics.DrawLines(leg,
                            new PointF[] { new PointF(side * 4, i * 4),
                        new PointF(side * (7 + i), i * 4 + 4),
                        new PointF(side * (6 + i), i * 4 + 8) });
                BodyImage(graphics, airborneBody, alpha);
                graphics.Restore(air);
            }
            if (fold > .005f)
            {
                GraphicsState ground = graphics.Save();
                float facing = (float)pose.Facing;
                if (Math.Abs(facing) < .15f)
                    facing = facing < 0 ? -.15f : .15f;
                graphics.ScaleTransform(facing, 1);
                float bob = pose.Mode == "crawl" ? Wave(pose.StepPhase * 2) * .35f : 0;
                if (pose.Mode == "takeoff")
                    bob = (float)Math.Min(1, pose.ModeSeconds / .18) * 1.1f;
                float sniff = pose.Mode == "sniff"
                    ? (float)(.5 - .5 * Math.Cos(pose.ModeSeconds * Math.PI * 2 / .85))
                    : 0;
                Legs(graphics, pose, fold, bob, sniff, true);
                GraphicsState body = graphics.Save();
                graphics.TranslateTransform(0, bob);
                if (pose.Mode == "sniff")
                    graphics.RotateTransform(sniff * 3);
                FoldedWing(graphics, fold * .65f, -3);
                BodyImage(graphics, standingBody, fold);
                FoldedWing(graphics, fold, -1.2f);
                Face(graphics, seconds, pose.Mode, fold, sniff, (float)pose.GroundHeight);
                graphics.Restore(body);
                Legs(graphics, pose, fold, bob, sniff, false);
                graphics.Restore(ground);
            }
        }
        finally
        {
            graphics.Restore(saved);
        }
    }
    private static void Wing(Graphics g, int side, double seconds, float alpha, float fold)
    {
        GraphicsState saved = g.Save();
        g.TranslateTransform(side * 4, -1);
        g.ScaleTransform(side, 1);
        float phase = (float)(seconds * Math.PI * 2 * 12), stroke = Wave(phase);
        g.RotateTransform(stroke * (34 - 20 * fold));
        g.ScaleTransform(1, .42f + .58f * (.5f + .5f * Wave(phase + Math.PI / 2)));
        using (GraphicsPath path = new GraphicsPath())
        using (
            Brush fill = new SolidBrush(Color.FromArgb((int)(Alpha(alpha) * 205), 238, 237, 229)))
        using (Pen rim = new Pen(Color.FromArgb((int)(Alpha(alpha) * 200), 123, 113, 106), .65f))
        using (Pen vein = new Pen(Color.FromArgb((int)(Alpha(alpha) * 130), 164, 150, 132), .5f))
        {
            path.AddBezier(0, 0, 13, -14, 33, -12, 30, -3);
            path.AddBezier(30, -3, 27, 9, 10, 10, 0, 0);
            g.FillPath(fill, path);
            g.DrawPath(rim, path);
            g.DrawLine(vein, 0, 0, 27, -4);
            g.DrawLine(vein, 0, 0, 23, 3);
            g.DrawLine(vein, 11, -2, 16, -9);
            g.DrawLine(vein, 14, 1, 19, 6);
        }
        g.Restore(saved);
    }
    private static void FoldedWing(Graphics g, float alpha, float y)
    {
        using (GraphicsPath wing = new GraphicsPath())
        using (
            Brush fill = new SolidBrush(Color.FromArgb((int)(Alpha(alpha) * 175), 225, 225, 213)))
        using (Pen rim = new Pen(Color.FromArgb((int)(Alpha(alpha) * 190), 136, 117, 98), .6f))
        {
            wing.AddBezier(1, y, -8, y - 5, -22, y - 3, -19, y + 1);
            wing.AddBezier(-19, y + 1, -13, y + 5, -4, y + 3, 1, y);
            g.FillPath(fill, wing);
            g.DrawPath(rim, wing);
            g.DrawLine(rim, 0, y, -17, y + 1);
        }
    }
    private static void Legs(
        Graphics g, FlyAnimation pose, float alpha, float bob, float sniff, bool far)
    {
        using (Pen leg = new Pen(
            Color.FromArgb((int)(alpha * (far ? 130 : 245)), far ? 104 : 73,
                far ? 72 : 43, far ? 45 : 24),
            far ? .9f : 1.25f))
        {
            leg.StartCap = LineCap.Round;
            leg.EndCap = LineCap.Round;
            for (int i = 0; i < 3; i++)
            {
                float anchor = (i - 1) * 6, foot = anchor + 2, lift = 0;
                if (pose.Mode == "crawl")
                {
                    double phase =
                        (pose.StepPhase + (i % 2 == 0 ? 0 : Math.PI) + (far ? Math.PI : 0)) /
                        (Math.PI * 2);
                    phase -= Math.Floor(phase);
                    if (phase < .6)
                        foot = anchor + 4 - (float)(phase / .6) * 7;
                    else
                    {
                        float t = (float)((phase - .6) / .4);
                        foot = anchor - 3 + t * 7;
                        lift = (float)Math.Sin(t * Math.PI) * 4;
                    }
                }
                else if (i == 2 && pose.Mode == "sniff")
                {
                    foot += sniff * 3;
                    lift = sniff * 2;
                }
                else if (i == 2 && pose.Mode == "idle")
                {
                    float groom = Math.Max(0, Wave(pose.ModeSeconds * 3) - .5f) * 2;
                    foot += groom * 7;
                    lift = groom * 8;
                }
                float offset = far ? -1 : 1;
                g.DrawLines(leg,
                    new PointF[] { new PointF(anchor, 5 + bob),
                        new PointF(anchor + offset * 2, 10 + bob - lift * .5f),
                        new PointF(foot, (float)pose.GroundHeight - lift) });
            }
        }
    }
    private static void Face(
        Graphics g, double seconds, string mode, float alpha, float sniff, float groundHeight)
    {
        using (Pen feeler = new Pen(Color.FromArgb((int)(alpha * 235), 79, 43, 25), .9f))
        {
            float sweep = Wave(seconds * 5) * 1.1f;
            g.DrawLines(feeler,
                new PointF[] { new PointF(13, -8), new PointF(16, -11),
                    new PointF(18 + sweep, -13) });
            g.DrawLines(feeler,
                new PointF[] { new PointF(10, -9), new PointF(11, -12),
                    new PointF(13 - sweep, -14) });
            if (mode == "sniff")
            {
                float reach = 2 + sniff * Math.Max(0, groundHeight - 8);
                feeler.Width = 1.3f;
                g.DrawLines(feeler,
                    new PointF[] { new PointF(16, 5), new PointF(17, 6 + reach * .55f),
                        new PointF(18 + sniff * 2, 6 + reach) });
                using (Brush tip = new SolidBrush(Color.FromArgb((int)(alpha * 230), 153, 88, 63)))
                    g.FillEllipse(tip, 17 + sniff * 2, 5 + reach, 2.8f, 1.8f);
            }
        }
        double blink = seconds % 4.1;
        if (blink < .12)
        {
            using (Brush lid = new SolidBrush(Color.FromArgb((int)(alpha * 230), 132, 43, 26)))
                g.FillEllipse(lid, 9, -6, 8, 11);
            using (Pen shut = new Pen(Color.FromArgb((int)(alpha * 250), 67, 30, 20), .9f))
                g.DrawArc(shut, 10, -3, 6, 3, 0, 180);
        }
        else
        {
            float look = mode == "sniff" ? 1.2f : Wave(seconds * 1.4) * .8f;
            using (Brush pupil = new SolidBrush(Color.FromArgb((int)(alpha * 170), 63, 19, 18)))
                g.FillEllipse(pupil, 13 + look, -1 + (mode == "sniff" ? 1 : 0), 1.8f, 2.6f);
        }
    }
    private void DrawHit(Graphics g, double age, double heading)
    {
        float opacity = (float)(age < 1.5 ? 1 : Math.Max(0, 1 - (age - 1.5) / .3));
        int phase = age < .12 ? 0 : age < .36 ? 1 : 2;
        double turn = Math.Max(0, Math.Min(1, age / .36));
        turn = turn * turn * (3 - 2 * turn);
        g.RotateTransform((float)((heading + Math.PI / 2) * 180 / Math.PI * (1 - turn)));
        if (phase == 0)
        {
            float t = (float)(age / .12);
            g.ScaleTransform(1 + t * .12f, 1 - t * .25f);
        }
        else if (phase == 1)
        {
            float t = (float)((age - .12) / .24);
            g.RotateTransform((float)Math.Sin(t * Math.PI) * 15);
            g.TranslateTransform(0, (float)Math.Sin(t * Math.PI) * -3);
        }
        else
        {
            float settle = (float)Math.Exp(-(age - .36) * 14);
            g.ScaleTransform(1 + settle * .1f, 1 - settle * .18f);
        }
        PaintFrame(g, death[phase], deathPivots[phase], opacity);
    }
    private static void BodyImage(Graphics g, Bitmap body, float alpha)
    {
        using (ImageAttributes attributes = Opacity(alpha))
            g.DrawImage(body, new Rectangle(-Center, -Center, WindowSize, WindowSize), 0, 0,
                WindowSize, WindowSize, GraphicsUnit.Pixel, attributes);
    }
    private static ImageAttributes Opacity(float alpha)
    {
        ImageAttributes attributes = new ImageAttributes();
        ColorMatrix matrix = new ColorMatrix();
        matrix.Matrix33 = Alpha(alpha);
        attributes.SetColorMatrix(matrix);
        attributes.SetWrapMode(WrapMode.Clamp);
        return attributes;
    }
    private void PaintFrame(Graphics g, Rectangle source, Point pivot, float alpha)
    {
        RectangleF target = new RectangleF((source.X - pivot.X) * Scale,
            (source.Y - pivot.Y) * Scale, source.Width * Scale, source.Height * Scale);
        using (ImageAttributes attributes = Opacity(alpha))
            g.DrawImage(atlas,
            new PointF[] { new PointF(target.Left, target.Top),
                new PointF(target.Right, target.Top), new PointF(target.Left, target.Bottom) },
            source, GraphicsUnit.Pixel, attributes);
    }
    public void Dispose()
    {
        airborneBody.Dispose();
        standingBody.Dispose();
        atlas.Dispose();
    }
    public void SavePreview(string outputPath)
    {
        using (Bitmap image = new Bitmap(960, 600, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(image))
        using (Font font = new Font("Segoe UI", 9))
        using (Brush text = new SolidBrush(Color.FromArgb(180, 205, 213)))
        using (Pen surface = new Pen(Color.FromArgb(55, 87, 95)))
        {
            g.Clear(Color.FromArgb(12, 21, 29));
            string[] modes = { "fly", "idle", "crawl", "sniff", "hit" };
            for (int row = 0; row < 5; row++)
                for (int col = 0; col < 8; col++)
                {
                    FlyAnimation pose = new FlyAnimation();
                    for (int k = 0; k <= 20; k++)
                        pose.Update(k * .08, modes[row], 0, row == 2 ? col * .45 : 0);
                    pose.Update(1.6 + col * .1, modes[row], 0, 0);
                    GraphicsState saved = g.Save();
                    g.TranslateTransform(col * 120 + 60, row * 120 + 48);
                    g.ScaleTransform(1.45f, 1.45f);
                    if (row > 0 && row < 4)
                        g.DrawLine(surface, -35, 16, 35, 16);
                    Draw(g, new PointF(0, 0), pose, 1 + col / 96.0, row == 4 ? col * .24 : -1);
                    g.Restore(saved);
                    g.DrawString(
                        modes[row] + " / " + (col + 1), font, text, col * 120 + 20, row * 120 + 98);
                }
            image.Save(outputPath, ImageFormat.Png);
        }
    }
}
