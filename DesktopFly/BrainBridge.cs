using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal sealed class MotorGoal
{
    public double? surfaceY { get; set; }
}
internal sealed class MotorCommand
{
    public double vx { get; set; }
    public double vy { get; set; }
    public bool land { get; set; }
    public double heading { get; set; }
    public long brainTick { get; set; }
    public string reason { get; set; }
    public string mode { get; set; }
    public MotorGoal goal { get; set; }
    private static bool InRange(double value, double limit)
    {
        return !Double.IsNaN(value) && !Double.IsInfinity(value) && Math.Abs(value) <= limit;
    }
    public bool IsValid()
    {
        if (!InRange(vx, 12) || !InRange(vy, 12) || !InRange(heading, Double.MaxValue))
            return false;
        if (goal != null && goal.surfaceY.HasValue && !InRange(goal.surfaceY.Value, 1000000))
            return false;
        return mode == null || mode == "fly" || mode == "approach" || mode == "takeoff" ||
            mode == "flee" || mode == "idle" || mode == "sniff" || mode == "crawl" ||
            mode == "offline";
    }
}

internal sealed class BrainBridge : IDisposable
{
    private readonly object gate = new object();
    private readonly Thread worker;
    private readonly string pipeName;
    private string pendingSensors;
    private MotorCommand command = new MotorCommand();
    private DateTime received = DateTime.MinValue;
    private volatile bool stopping;
    private NamedPipeClientStream activePipe;
    public BrainBridge(string pipeName = "FlyWireDesktopBrain-v1")
    {
        this.pipeName = pipeName;
        worker = new Thread(Loop) { IsBackground = true, Name = "FlyWire sensor bridge" };
        worker.Start();
    }
    public void Publish(string sensors)
    {
        lock (gate)
            pendingSensors = sensors;
    }
    public MotorCommand Latest()
    {
        lock (gate)
            return (DateTime.UtcNow - received).TotalMilliseconds < 700
            ? command
            : new MotorCommand { reason = "Waiting for FlyWire brain" };
    }
    private void Loop()
    {
        JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32768 };
        while (!stopping)
        {
            try
            {
                using (NamedPipeClientStream pipe = new NamedPipeClientStream(
                           ".", pipeName, PipeDirection.InOut, PipeOptions.None))
                {
                    lock (gate)
                        activePipe = pipe;
                    pipe.Connect(1000);
                    using (StreamReader reader = new StreamReader(pipe, Encoding.UTF8, false, 4096,
                               true))
                    using (StreamWriter writer = new StreamWriter(
                        pipe, new UTF8Encoding(false), 4096, true)
                    { AutoFlush = true })
                    {
                        while (!stopping)
                        {
                            string payload;
                            lock (gate)
                            {
                                payload = pendingSensors;
                                pendingSensors = null;
                            }
                            if (payload == null)
                            {
                                Thread.Sleep(50);
                                continue;
                            }
                            writer.WriteLine(payload);
                            string response = ReadLimitedLine(reader, 4096);
                            MotorCommand next = json.Deserialize<MotorCommand>(response);
                            if (next == null || !next.IsValid())
                                throw new InvalidDataException("Invalid brain motor command");
                            lock (gate)
                            {
                                command = next;
                                received = DateTime.UtcNow;
                            }
                            Thread.Sleep(70);
                        }
                    }
                }
            }
            catch (IOException)
            {
            }
            catch (TimeoutException)
            {
            }
            catch (InvalidOperationException)
            {
            }
            catch (ArgumentException)
            {
            }
            finally
            {
                lock (gate)
                    activePipe = null;
            }
            if (!stopping)
                Thread.Sleep(500);
        }
    }
    private static string ReadLimitedLine(TextReader reader, int maximum)
    {
        StringBuilder text = new StringBuilder();
        while (text.Length <= maximum)
        {
            int value = reader.Read();
            if (value < 0)
                throw new EndOfStreamException();
            if (value == '\n')
                return text.ToString();
            text.Append((char)value);
        }
        throw new InvalidDataException("Brain response too large");
    }
    public void Dispose()
    {
        stopping = true;
        lock (gate)
        {
            if (activePipe != null)
                activePipe.Dispose();
        }
        worker.Join(1200);
    }
}
