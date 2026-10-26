using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

internal static class IconBuilder
{
    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(IntPtr icon);

    public static void Main(string[] args)
    {
        using (FlySprites sprites = new FlySprites(args[0]))
        using (Bitmap image = new Bitmap(48, 48, PixelFormat.Format32bppArgb))
        using (Graphics graphics = Graphics.FromImage(image))
        {
            graphics.Clear(Color.Transparent);
            graphics.ScaleTransform(.75f, .75f);
            FlyAnimation pose = new FlyAnimation();
            pose.Update(0, "fly", -Math.PI / 2, 0);
            sprites.Draw(graphics, new PointF(32, 32), pose, .01, -1);
            IntPtr handle = image.GetHicon();
            try
            {
                using (Icon icon = (Icon)Icon.FromHandle(handle).Clone())
                using (FileStream file = File.Create(args[1]))
                    icon.Save(file);
            }
            finally { DestroyIcon(handle); }
        }
    }
}
