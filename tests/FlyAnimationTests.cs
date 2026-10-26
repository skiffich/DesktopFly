using System;
using System.Drawing;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static class FlyAnimationTests
{
    private static void Check(bool value, string message)
    {
        if (!value)
            throw new Exception(message);
    }
    private static void CheckSensorFreshness()
    {
        string pipeName = "FlyWire-test-" + Guid.NewGuid().ToString("N");
        int frames = 0;
        Exception error = null;
        using (
            NamedPipeServerStream server = new NamedPipeServerStream(pipeName, PipeDirection.InOut))
        {
            Thread receiver = new Thread(delegate ()
            {
                try
                {
                    server.WaitForConnection();
                    using (StreamReader reader = new StreamReader(server, Encoding.UTF8, false,
                               4096, true))
                    using (StreamWriter writer = new StreamWriter(
                        server, new UTF8Encoding(false), 4096, true)
                    { AutoFlush = true })
                    {
                        for (int i = 0; i < 2; i++)
                        {
                            if (reader.ReadLine() == null)
                                throw new EndOfStreamException();
                            writer.WriteLine("{\"vx\":1,\"mode\":\"fly\"}");
                            Interlocked.Increment(ref frames);
                        }
                    }
                }
                catch (Exception failure)
                {
                    error = failure;
                }
            })
            { IsBackground = true };
            receiver.Start();
            try
            {
                using (BrainBridge bridge = new BrainBridge(pipeName))
                {
                    bridge.Publish("{\"frame\":1}");
                    Check(SpinWait.SpinUntil(delegate
                    {
                        return Thread.VolatileRead(ref frames) >= 1;
                    }, 3000), "First sensor frame must arrive");
                    Thread.Sleep(220);
                    Check(Thread.VolatileRead(ref frames) == 1,
                        "A consumed sensor frame must not be resent");
                    bridge.Publish("{\"frame\":2}");
                    Check(SpinWait.SpinUntil(delegate
                    {
                        return Thread.VolatileRead(ref frames) == 2;
                    }, 3000), "New sensor frames must resume delivery");
                }
            }
            finally
            {
                server.Dispose();
                receiver.Join(1200);
            }
            Check(error == null, "Isolated pipe test failed: " + error);
        }
    }
    public static void Main(string[] arguments)
    {
        CheckSensorFreshness();
        FlyAnimation pose = new FlyAnimation();
        pose.Update(0, "fly", 0, 0);
        pose.Update(.016, "idle", 0, 0);
        Check(pose.Fold > 0 && pose.Fold < 1, "Landing must blend folded wings");
        for (int i = 2; i < 60; i++)
            pose.Update(i * .016, "idle", 0, 0);
        Check(pose.Fold > .99, "Grounded fly must fold its wings");
        double before = pose.StepPhase;
        pose.Update(1, "crawl", 0, 0);
        Check(pose.StepPhase == before, "Stopped crawler must not moonwalk");
        pose.Update(1.016, "crawl", 0, 4.5);
        Check(Math.Abs(pose.StepPhase - before - Math.PI) < 1e-6,
            "Gait must follow travelled distance");
        double heading = pose.Heading;
        pose.Update(1.032, "crawl", Math.PI, 0);
        Check(Math.Abs(pose.Heading - heading) < Math.PI, "Turn must not snap");
        pose.Update(1.05, "takeoff", 0, 0);
        Check(pose.Fold > .99, "Takeoff starts with folded wings");
        pose.Update(1.3, "takeoff", 0, 0);
        Check(pose.Fold < .3, "Takeoff unfolds wings");
        bool rejected = false;
        try
        {
            pose.Update(Double.NaN, "fly", 0, 0);
        }
        catch (ArgumentException)
        {
            rejected = true;
        }
        Check(rejected, "Invalid animation time must be rejected");
        pose.Update(1.4, "crawl", 0, 0, 22);
        Check(pose.GroundHeight == 22, "Feet must follow the sensed support height");
        pose.Update(1.42, "fly", Double.MaxValue, 0);
        Check(Math.Abs(pose.Heading) < 20,
            "Finite but huge angles must not overflow drawing transforms");
        JavaScriptSerializer json = new JavaScriptSerializer();
        MotorCommand contact = json.Deserialize<MotorCommand>(
            "{\"mode\":\"crawl\",\"vx\":0.5,\"goal\":{\"surfaceY\":300}}");
        Check(contact.IsValid() && contact.goal.surfaceY == 300,
            "Surface height must deserialize without losing the contact pose");
        Check(!new MotorCommand { vx = 13 }.IsValid(), "Unsafe motor velocity rejected");
        Check(!new MotorCommand { mode = "run-command" }.IsValid(), "Unknown modes rejected");
        Check(!new MotorCommand { goal = new MotorGoal { surfaceY = Double.NaN } }.IsValid(),
            "Invalid surface coordinate rejected");
        Check(!new MotorCommand { goal = new MotorGoal { surfaceY = 1000001 } }.IsValid(),
            "Out-of-range surface rejected");
        foreach (double value in new double[] { Double.NaN, Double.PositiveInfinity,
                     Double.NegativeInfinity, 12.001, -12.001 })
        {
            Check(
                !new MotorCommand { vx = value }.IsValid(), "Invalid horizontal velocity rejected");
            Check(!new MotorCommand { vy = value }.IsValid(), "Invalid vertical velocity rejected");
        }
        Check(
            new MotorCommand
            {
                vx = 12,
                vy = -12,
                heading = Double.MaxValue,
                goal = new MotorGoal { surfaceY = 1000000 }
            }.IsValid(),
            "Finite boundary values accepted");
        Check(!new MotorCommand { heading = Double.PositiveInfinity }.IsValid(),
            "Infinite heading rejected");
        using (FlySprites sprites = new FlySprites(arguments[0]))
        {
            using (Bitmap image = new Bitmap(80, 80))
            using (Graphics g = Graphics.FromImage(image))
            {
                sprites.Draw(g, new PointF(40, 40), pose, 2, -1);
                Check(image.GetPixel(0, 0).A == 0, "Sprite corner must remain transparent");
                int opaque = 0;
                for (int y = 0; y < 80; y++)
                    for (int x = 0; x < 80; x++)
                        if (image.GetPixel(x, y).A > 0)
                            opaque++;
                Check(opaque > 100 && opaque < 4000,
                    "Body and appendages must be visible without opaque background");
                for (int i = 0; i < 20; i++)
                    sprites.Draw(g, new PointF(40, 40), pose, 2, i * .1);
            }
        }
        Console.WriteLine(
            "PASS: sensor freshness over an isolated pipe; fold/unfold, gait, turning, takeoff, command validation, transparency and hit sequence.");
    }
}
