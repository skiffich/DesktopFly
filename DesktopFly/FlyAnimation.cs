using System;

// Animation time is monotonic. Walking is driven by distance, not a free-running timer.
public sealed class FlyAnimation
{
    public double Fold { get; private set; }
    public double Heading { get; private set; }
    public double Facing { get; private set; }
    public double StepPhase { get; private set; }
    public double ModeSeconds { get; private set; }
    public string Mode { get; private set; }
    public double GroundHeight { get; private set; }
    private double last = Double.NaN, started;

    public FlyAnimation()
    {
        Facing = 1;
        Mode = "fly";
        GroundHeight = 16;
    }

    public void Update(
        double seconds, string mode, double heading, double travelled, double groundHeight = 16)
    {
        if (Double.IsNaN(seconds) || Double.IsInfinity(seconds) || Double.IsNaN(heading) ||
            Double.IsInfinity(heading) || Double.IsNaN(travelled) || Double.IsInfinity(travelled) ||
            travelled < 0 || Double.IsNaN(groundHeight) || Double.IsInfinity(groundHeight))
            throw new ArgumentException("Invalid animation sample");
        double dt = Double.IsNaN(last) ? 0 : Math.Max(0, Math.Min(.08, seconds - last));
        heading = Math.IEEERemainder(heading, Math.PI * 2);
        if (Double.IsNaN(last))
        {
            Heading = heading;
            started = seconds;
        }
        last = seconds;
        if (mode != Mode)
        {
            Mode = mode;
            started = seconds;
        }
        ModeSeconds = Math.Max(0, seconds - started);
        bool contact = mode == "idle" || mode == "sniff" || mode == "crawl";
        double target = contact || mode == "takeoff" && ModeSeconds < .05
            ? 1
            : mode == "approach" ? .18 : 0;
        GroundHeight = Math.Max(8, Math.Min(24, groundHeight));
        Fold += (target - Fold) * (1 - Math.Exp(-dt / (target > Fold ? .08 : .045)));
        double difference = Math.Atan2(Math.Sin(heading - Heading), Math.Cos(heading - Heading));
        Heading += difference * (1 - Math.Exp(-dt / .065));
        double facing = Math.Cos(heading) >= 0 ? 1 : -1;
        Facing += Math.Max(-dt * 10, Math.Min(dt * 10, facing - Facing));
        if (mode == "crawl")
            StepPhase += Math.Min(8, travelled) * Math.PI * 2 / 9;
    }
}
