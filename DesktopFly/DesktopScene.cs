using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Windows.Automation;
using System.Text;

internal sealed class Place
{
    public int x { get; set; }
    public int y { get; set; }
    public string kind { get; set; }
    public double? x1 { get; set; }
    public double? x2 { get; set; }
    public double? strength { get; set; }
    public bool? full { get; set; }
}
internal sealed class DesktopScene
{
    [StructLayout(LayoutKind.Sequential)]
    private struct NativeRect
    {
        public int Left, Top, Right, Bottom;
    }
    private delegate bool WindowVisitor(IntPtr window, IntPtr parameter);
    [DllImport("user32.dll")]
    private static extern bool EnumWindows(WindowVisitor callback, IntPtr parameter);
    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr window, out NativeRect rectangle);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string className, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindowEx(
        IntPtr parent, IntPtr after, string className, string title);
    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder name, int count);
    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);
    [StructLayout(LayoutKind.Sequential)]
    private struct BinInfo { public uint size; public long bytes, items; }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SHQueryRecycleBin(string root, ref BinInfo info);
    private Rectangle binArea;
    internal static bool IsUncovered(Rectangle target, IEnumerable<Rectangle> windows)
    {
        if (target.IsEmpty) return false;
        foreach (Rectangle window in windows)
            if (window.IntersectsWith(target)) return false;
        return true;
    }
    private static bool BinVisible(Rectangle target, IntPtr ownWindow)
    {
        List<Rectangle> covers = new List<Rectangle>();
        EnumWindows(delegate(IntPtr window, IntPtr unused)
        {
            if (window == ownWindow || !IsWindowVisible(window) || IsIconic(window)) return true;
            int cloaked;
            if (DwmGetWindowAttribute(window, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
            StringBuilder name = new StringBuilder(128);
            GetClassName(window, name, name.Capacity);
            if (name.ToString() == "Progman" || name.ToString() == "WorkerW") return true;
            NativeRect r;
            if (GetWindowRect(window, out r))
                covers.Add(Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom));
            return true;
        }, IntPtr.Zero);
        return IsUncovered(target, covers);
    }
    internal static bool? BinFull()
    {
        BinInfo info = new BinInfo { size = (uint)Marshal.SizeOf(typeof(BinInfo)) };
        return SHQueryRecycleBin(null, ref info) == 0 && info.items >= 0 ? (bool?)(info.items > 0) : null;
    }
    private DateTime lastCapture = DateTime.MinValue, lastPlaces = DateTime.MinValue;
    private readonly ScreenPerception vision = new ScreenPerception();
    private List<Place> places = new List<Place>();
    private List<Place> geometryPlaces = new List<Place>();
    private Point previousCursor;
    private DateTime previousCursorTime = DateTime.MinValue;
    public Point? BinOverride;
    public double[] Retina
    {
        get
        {
            return vision.Retina;
        }
    }
    public double[] Motion
    {
        get
        {
            return vision.Motion;
        }
    }
    public double CursorSpeed { get; private set; }
    public double[] Eyes { get { return vision.Eyes; } }
    public double[] LightOn { get { return vision.LightOn; } }
    public double[] LightOff { get { return vision.LightOff; } }
    public List<Place> Places
    {
        get
        {
            return places;
        }
    }

    public void Update(IntPtr ownWindow, Screen screen, Point body, double heading)
    {
        DateTime now = DateTime.UtcNow;
        Point cursor = Cursor.Position;
        if (previousCursorTime != DateTime.MinValue)
            CursorSpeed = Math.Min(20000,
                Math.Sqrt(Math.Pow(cursor.X - previousCursor.X, 2) +
                    Math.Pow(cursor.Y - previousCursor.Y, 2)) /
                    Math.Max(.01, (now - previousCursorTime).TotalSeconds));
        previousCursor = cursor;
        previousCursorTime = now;
        Rectangle own = Rectangle.Empty;
        NativeRect nativeOwn;
        if (GetWindowRect(ownWindow, out nativeOwn))
            own = Rectangle.FromLTRB(nativeOwn.Left - 12, nativeOwn.Top - 12, nativeOwn.Right + 12,
                nativeOwn.Bottom + 12);
        if ((now - lastPlaces).TotalSeconds > 1)
        {
            lastPlaces = now;
            Rectangle bounds = screen.WorkingArea;
            List<Place> found = new List<Place>();
            EnumWindows(delegate (IntPtr window, IntPtr parameter)
            {
                if (window == ownWindow || !IsWindowVisible(window) || found.Count >= 100)
                    return true;
                NativeRect rectangle;
                if (GetWindowRect(window, out rectangle) &&
                    rectangle.Right - rectangle.Left > 200 &&
                    rectangle.Bottom - rectangle.Top > 120)
                {
                    int x1 = Math.Max(bounds.Left + 48, rectangle.Left + 20),
                        x2 = Math.Min(bounds.Right - 48, rectangle.Right - 20),
                        y = rectangle.Top + 2;
                    if (x2 - x1 > 40 && y >= bounds.Top + 64 && y < bounds.Bottom - 48)
                    {
                        found.Add(new Place
                        {
                            x = (x1 + x2) / 2,
                            y = y,
                            x1 = x1,
                            x2 = x2,
                            kind = "window",
                            strength = 1
                        });
                    }
                }
                return true;
            }, IntPtr.Zero);
            binArea = BinOverride.HasValue
                ? new Rectangle(BinOverride.Value.X - 28, BinOverride.Value.Y - 8, 56, 56)
                : LocateBin().GetValueOrDefault();
            if (!binArea.IsEmpty && bounds.Contains(binArea) && BinVisible(binArea, ownWindow))
            {
                bool? full = BinFull();
                found.Add(new Place {
                    x = binArea.Left + binArea.Width / 2, y = binArea.Top + 8,
                    x1 = binArea.Left, x2 = binArea.Right, kind = "bin",
                    strength = full == true ? 1 : .55, full = full
                });
            }
            geometryPlaces = found;
        }
        if ((now - lastCapture).TotalMilliseconds < 200)
            return;
        lastCapture = now;
        try
        {
            Rectangle bounds = screen.WorkingArea;
            using (Bitmap capture = new Bitmap(bounds.Width, bounds.Height))
            using (Graphics graphics = Graphics.FromImage(capture))
            using (Bitmap thumbnail = new Bitmap(
                320, 180, System.Drawing.Imaging.PixelFormat.Format32bppArgb))
            using (Graphics tiny = Graphics.FromImage(thumbnail))
            {
                graphics.CopyFromScreen(bounds.Location, Point.Empty, bounds.Size);
                tiny.InterpolationMode = InterpolationMode.HighQualityBilinear;
                tiny.DrawImage(capture, new Rectangle(0, 0, 320, 180));
                vision.Analyze(thumbnail, bounds, own, body, heading);
                List<Place> combined = new List<Place>(geometryPlaces);
                if (!binArea.IsEmpty && !BinVisible(binArea, ownWindow))
                    combined.RemoveAll(p => p.kind == "bin");
                combined.AddRange(vision.Surfaces);
                if (combined.Count > 100)
                    combined.RemoveRange(100, combined.Count - 100);
                places = combined;
            }
        }
        catch (System.ComponentModel.Win32Exception)
        {
        }
        catch (ArgumentException)
        {
        }
    }

    private static Rectangle? LocateBin()
    {
        // Only desktop icon labels are compared locally. No window titles or labels leave this
        // method.
        try
        {
            IntPtr desktop = FindWindow("Progman", null),
                   view = FindWindowEx(desktop, IntPtr.Zero, "SHELLDLL_DefView", null);
            if (view == IntPtr.Zero)
            {
                EnumWindows(delegate (IntPtr window, IntPtr parameter)
                {
                    IntPtr candidate = FindWindowEx(window, IntPtr.Zero, "SHELLDLL_DefView", null);
                    if (candidate != IntPtr.Zero)
                        view = candidate;
                    return true;
                }, IntPtr.Zero);
            }
            if (view == IntPtr.Zero)
                return null;
            AutomationElement element = AutomationElement.FromHandle(view);
            AutomationElementCollection icons = element.FindAll(TreeScope.Descendants,
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem));
            foreach (AutomationElement icon in icons)
            {
                string name = icon.Current.Name;
                if (name == "Recycle Bin" || name == "Кошик" || name == "Корзина")
                {
                    System.Windows.Rect rectangle = icon.Current.BoundingRectangle;
                    if (!rectangle.IsEmpty)
                        return new Rectangle((int)rectangle.Left,(int)rectangle.Top,
                            (int)rectangle.Width,(int)rectangle.Height);
                }
            }
        }
        catch (ElementNotAvailableException)
        {
        }
        catch (InvalidOperationException)
        {
        }
        catch (UnauthorizedAccessException)
        {
        }
        catch (COMException)
        {
        }
        catch (ArgumentException)
        {
        }
        return null;
    }
}
