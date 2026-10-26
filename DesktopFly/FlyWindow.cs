using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class FlyWindow : Form
{
    private readonly Timer timer = new Timer { Interval = 15 };
    private readonly BrainBridge brain = new BrainBridge();
    private readonly DesktopScene scene = new DesktopScene();
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private readonly FlySprites sprites;
    private readonly NotifyIcon tray;
    private readonly Icon flyIcon;
    private readonly ContextMenuStrip menu;
    private readonly Random random = new Random();
    private readonly bool inspection;
    private readonly bool overlayInspection;
    private PointF position;
    private double heading;
    private readonly System.Diagnostics.Stopwatch animation =
        System.Diagnostics.Stopwatch.StartNew();
    private readonly FlyAnimation pose = new FlyAnimation();
    private double previousFrameSeconds, deadAnimationAt;
    private bool dead, paused, previousButton;
    private DateTime respawnAt, nextSense = DateTime.MinValue;
    [DllImport("user32.dll")]
    private static extern bool RegisterHotKey(IntPtr handle, int id, uint modifiers, uint key);
    [DllImport("user32.dll")]
    private static extern bool UnregisterHotKey(IntPtr handle, int id);
    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();
    protected override bool ShowWithoutActivation
    {
        get
        {
            return !inspection && !overlayInspection;
        }
    }
    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams value = base.CreateParams;
            if (!inspection)
            {
                value.ExStyle |= 0x00080000;
                if (!overlayInspection)
                    value.ExStyle |= 0x08000080;
            }
            return value;
        }
    }
    private Point BodyCenter
    {
        get
        {
            return new Point(ClientSize.Width / 2, ClientSize.Height / 2);
        }
    }
    private FlyWindow(string assetsDirectory, bool inspect, bool inspectOverlay)
    {
        inspection = inspect;
        overlayInspection = inspectOverlay;
        sprites = new FlySprites(assetsDirectory);
        flyIcon = new Icon(Path.Combine(assetsDirectory, "neurofly.ico"));
        Icon = flyIcon;
        Text = inspect ? "NeuroFly - Inspection"
            : inspectOverlay ? "NeuroFly - Overlay inspection" : "NeuroFly";
        FormBorderStyle = inspect ? FormBorderStyle.FixedSingle : FormBorderStyle.None;
        ShowInTaskbar = inspect || inspectOverlay;
        TopMost = true;
        DoubleBuffered = true;
        MaximizeBox = false;
        MinimizeBox = false;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.FromArgb(20, 29, 39);
        ClientSize =
            inspect ? new Size(240, 160) : new Size(FlySprites.WindowSize, FlySprites.WindowSize);
        StartPosition = FormStartPosition.Manual;
        Rectangle bounds = Screen.PrimaryScreen.WorkingArea;
        position = new PointF(bounds.Left + bounds.Width / 2, bounds.Top + bounds.Height / 2);
        menu = new ContextMenuStrip();
        menu.Items.Add("Pause / resume sensors and fly", null, delegate
        { paused = !paused; });
        menu.Items.Add("New fly", null, delegate
        { Respawn(); });
        menu.Items.Add("Exit (Ctrl+Shift+F12)", null, delegate
        { Close(); });
        ContextMenuStrip = menu;
        tray = new NotifyIcon
        {
            Visible = true,
            Icon = flyIcon,
            Text = "NeuroFly | FlyWire brain",
            ContextMenuStrip = menu
        };
        MouseDown += delegate (object sender, MouseEventArgs e)
        {
            if (e.Button == MouseButtons.Left)
                Swat();
        };
        Shown += delegate
        {
            RenderFrame();
            bool exit = RegisterHotKey(Handle, 1, 0x4006, (uint)Keys.F12),
                 bin = RegisterHotKey(Handle, 2, 0x4006, (uint)Keys.B);
            tray.ShowBalloonTip(6000, "NeuroFly",
                exit && bin
                    ? "Brain-controlled. Ctrl+Shift+B: bin anchor. Ctrl+Shift+F12: exit. Local luminance and geometry sensors active."
                    : "Use tray menu to exit. Some hotkeys are unavailable.",
                ToolTipIcon.Info);
        };
        Location = new Point((int)position.X, (int)position.Y);
        timer.Tick += UpdateFly;
        timer.Start();
    }
    protected override void WndProc(ref Message message)
    {
        if (message.Msg == 0x0312)
        {
            if (message.WParam.ToInt32() == 1)
                Close();
            if (message.WParam.ToInt32() == 2)
                scene.BinOverride = Cursor.Position;
        }
        base.WndProc(ref message);
    }
    private void Swat()
    {
        if (dead || paused)
            return;
        dead = true;
        deadAnimationAt = animation.Elapsed.TotalSeconds;
        respawnAt = DateTime.UtcNow.AddSeconds(10 + random.Next(16));
        RenderFrame();
    }
    private void Respawn()
    {
        Rectangle bounds = Screen.FromPoint(Cursor.Position).WorkingArea;
        position =
            new PointF(bounds.Right - FlySprites.WindowSize - 22, bounds.Top + bounds.Height / 2);
        heading = Math.PI;
        dead = false;
        Show();
    }
    private void UpdateFly(object sender, EventArgs arguments)
    {
        DateTime now = DateTime.UtcNow;
        Point cursor = Cursor.Position;
        double seconds = animation.Elapsed.TotalSeconds,
               frameScale = Math.Min(.05, Math.Max(0, seconds - previousFrameSeconds)) * 60;
        previousFrameSeconds = seconds;
        Point body = PointToScreen(BodyCenter);
        Screen screen = Screen.FromPoint(body);
        if (now >= nextSense)
        {
            nextSense = now.AddMilliseconds(100);
            if (!paused && !dead)
                scene.Update(Handle, screen, body, heading);
            Rectangle bounds = screen.WorkingArea;
            Point inset = new Point(body.X - Left, body.Y - Top);
            brain.Publish(json.Serialize(new
            {
                x = body.X,
                y = body.Y,
                cursorX = cursor.X,
                cursorY = cursor.Y,
                cursorSpeed = scene.CursorSpeed,
                heading = heading,
                bounds = new
                {
                    left = bounds.Left,
                    right = bounds.Right,
                    top = bounds.Top,
                    bottom = bounds.Bottom
                },
                movementBounds =
                    new
                    {
                        left = bounds.Left + inset.X,
                        right = bounds.Right - Width + inset.X,
                        top = bounds.Top + inset.Y,
                        bottom = bounds.Bottom - Height + inset.Y
                    },
                retina = scene.Retina,
                eyes = scene.Eyes,
                lightOn = scene.LightOn,
                lightOff = scene.LightOff,
                motion = scene.Motion,
                places = scene.Places,
                paused = paused || menu.Visible,
                dead = dead
            }));
        }
        if (paused || menu.Visible)
            return;
        if (dead)
        {
            if (now >= respawnAt)
                Respawn();
            else if (seconds - deadAnimationAt > 1.8)
                Hide();
            else
                RenderFrame();
            return;
        }
        bool button = (Control.MouseButtons & MouseButtons.Left) != 0;
        double distance =
            Math.Sqrt(Math.Pow(cursor.X - body.X, 2) + Math.Pow(cursor.Y - body.Y, 2));
        if (button && !previousButton && distance < 28)
            Swat();
        previousButton = button;
        if (dead)
            return;
        MotorCommand motor = brain.Latest();
        string behaviorMode = motor.mode ?? "fly";
        PointF before = position;
        position.X += (float)(motor.vx * frameScale);
        position.Y += (float)(motor.vy * frameScale);
        heading = motor.heading;
        Rectangle area = Screen.FromPoint(new Point(
            (int)position.X + FlySprites.Center,
            (int)position.Y + FlySprites.Center)).WorkingArea;
        position.X = Math.Max(area.Left, Math.Min(area.Right - Width, position.X));
        position.Y = Math.Max(area.Top, Math.Min(area.Bottom - Height, position.Y));
        Location = new Point((int)Math.Round(position.X), (int)Math.Round(position.Y));
        double footHeight = 16;
        if (motor.land && motor.goal != null && motor.goal.surfaceY.HasValue &&
            behaviorMode != "takeoff")
            footHeight = motor.goal.surfaceY.Value - position.Y - BodyCenter.Y;
        pose.Update(seconds, behaviorMode, heading,
            Math.Sqrt(Math.Pow(position.X - before.X, 2) + Math.Pow(position.Y - before.Y, 2)),
            footHeight);
        RenderFrame();
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        if (inspection)
            sprites.Draw(e.Graphics, BodyCenter, pose, animation.Elapsed.TotalSeconds,
                dead ? animation.Elapsed.TotalSeconds - deadAnimationAt : -1);
    }
    private void RenderFrame()
    {
        if (inspection)
        {
            Invalidate();
            return;
        }
        if (!IsHandleCreated || !Visible)
            return;
        using (
            Bitmap frame = new Bitmap(FlySprites.WindowSize, FlySprites.WindowSize,
                System.Drawing.Imaging.PixelFormat.Format32bppPArgb))
        using (Graphics graphics = Graphics.FromImage(frame))
        {
            graphics.Clear(Color.Transparent);
            sprites.Draw(graphics,
                new PointF(
                    FlySprites.Center + position.X - Left, FlySprites.Center + position.Y - Top),
                pose, animation.Elapsed.TotalSeconds,
                dead ? animation.Elapsed.TotalSeconds - deadAnimationAt : -1);
            LayeredSprite.Present(Handle, frame, Location);
        }
    }
    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            timer.Stop();
            timer.Dispose();
            brain.Dispose();
            UnregisterHotKey(Handle, 1);
            UnregisterHotKey(Handle, 2);
            tray.Visible = false;
            tray.Dispose();
            menu.Dispose();
            sprites.Dispose();
            flyIcon.Dispose();
        }
        base.Dispose(disposing);
    }
    [STAThread]
    public static void Main(string[] arguments)
    {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        try
        {
            Application.Run(
                new FlyWindow(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "assets"),
                    Array.IndexOf(arguments, "--inspect") >= 0,
                    Array.IndexOf(arguments, "--inspect-overlay") >= 0));
        }
        catch (Exception error)
        {
            MessageBox.Show(
                error.Message, "NeuroFly", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
