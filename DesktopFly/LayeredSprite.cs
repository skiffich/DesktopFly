using System;
using System.ComponentModel;
using System.Drawing;
using System.Runtime.InteropServices;

internal static class LayeredSprite
{
    [StructLayout(LayoutKind.Sequential)]
    private struct NativePoint
    {
        public int X, Y;
        public NativePoint(int x, int y)
        {
            X = x;
            Y = y;
        }
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct NativeSize
    {
        public int Width, Height;
        public NativeSize(int width, int height)
        {
            Width = width;
            Height = height;
        }
    }
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    private struct Blend
    {
        public byte Operation, Flags, ConstantAlpha, Format;
    }
    [DllImport("user32.dll")]
    private static extern IntPtr GetDC(IntPtr window);
    [DllImport("user32.dll")]
    private static extern int ReleaseDC(IntPtr window, IntPtr dc);
    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")]
    private static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")]
    private static extern IntPtr SelectObject(IntPtr dc, IntPtr value);
    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(IntPtr value);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool UpdateLayeredWindow(IntPtr window, IntPtr destinationDC,
        ref NativePoint destination, ref NativeSize size, IntPtr sourceDC, ref NativePoint source,
        uint colorKey, ref Blend blend, uint flags);

    public static void Present(IntPtr window, Bitmap bitmap, Point location)
    {
        IntPtr screen = GetDC(IntPtr.Zero), memory = IntPtr.Zero, image = IntPtr.Zero,
               previous = IntPtr.Zero;
        try
        {
            if (screen == IntPtr.Zero)
                throw new Win32Exception();
            memory = CreateCompatibleDC(screen);
            if (memory == IntPtr.Zero)
                throw new Win32Exception();
            image = bitmap.GetHbitmap(Color.FromArgb(0));
            previous = SelectObject(memory, image);
            NativePoint destination = new NativePoint(location.X, location.Y),
                        origin = new NativePoint(0, 0);
            NativeSize size = new NativeSize(bitmap.Width, bitmap.Height);
            Blend blend = new Blend { Operation = 0, Flags = 0, ConstantAlpha = 255, Format = 1 };
            if (!UpdateLayeredWindow(
                    window, screen, ref destination, ref size, memory, ref origin, 0, ref blend, 2))
                throw new Win32Exception(Marshal.GetLastWin32Error());
        }
        finally
        {
            if (previous != IntPtr.Zero && memory != IntPtr.Zero)
                SelectObject(memory, previous);
            if (image != IntPtr.Zero)
                DeleteObject(image);
            if (memory != IntPtr.Zero)
                DeleteDC(memory);
            if (screen != IntPtr.Zero)
                ReleaseDC(IntPtr.Zero, screen);
        }
    }
}
