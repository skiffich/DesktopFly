struct State {
    float v, adaptation, rate, current;
    uint refractory;
    int lastSpike;
    uint spiked, padding;
};
cbuffer Config : register(b0) { uint count, tick; float scale; uint groups; };
StructuredBuffer<uint> offsets : register(t0);
StructuredBuffer<uint> sources : register(t1);
StructuredBuffer<float> weights : register(t2);
StructuredBuffer<State> previous : register(t3);
StructuredBuffer<uint> codes : register(t4);
StructuredBuffer<float> external : register(t5);
StructuredBuffer<float> impulses : register(t6);
RWStructuredBuffer<State> next : register(u0);
RWStructuredBuffer<uint> flow : register(u1);

[numthreads(128, 1, 1)]
void main(uint3 thread : SV_DispatchThreadID) {
    uint i = thread.x;
    if (i >= count) return;
    precise float current = external[i];
    for (uint e = offsets[i]; e < offsets[i + 1]; ++e) {
        uint source = sources[e];
        if (previous[source].spiked == 0) continue;
        float weight = weights[e] * scale;
        current += weight;
        InterlockedAdd(flow[codes[source] * groups + codes[i]], (uint)round(abs(weight) * 1024.0));
    }
    current += impulses[i];
    State s = previous[i];
    s.current = current;
    s.rate *= .92;
    s.adaptation *= .987;
    s.spiked = 0;
    if (s.refractory > 0) { s.refractory--; s.v = 0; }
    else {
        s.v = max(-2.0, s.v * .84 + clamp(current, -3.0, 3.0));
        if (s.v >= 1.0 + s.adaptation) {
            s.v = 0; s.refractory = 3; s.adaptation += .16;
            s.rate++; s.lastSpike = (int)tick; s.spiked = 1;
        }
    }
    next[i] = s;
}
