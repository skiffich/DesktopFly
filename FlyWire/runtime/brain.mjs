export class Brain {
  constructor(graph, options = {}) {
    this.graph = graph;
    const n = graph.n;
    this.v = new Float32Array(n);
    this.adaptation = new Float32Array(n);
    this.refractory = new Uint8Array(n);
    this.rates = new Float32Array(n);
    this.current = new Float32Array(n);
    this.lastSpike = new Int32Array(n).fill(-100000);
    this.weights = new Float32Array(graph.targets.length);
    this.gain = options.gain ?? 0.45;
    for (let e = 0; e < this.weights.length; e++) {
      const source = graph.sources[e],
        target = graph.targets[e],
        nt = graph.transmitters[source];
      this.weights[e] =
        ((nt === 2 || nt === 3 ? -1 : 1) * graph.counts[e] * this.gain) /
        Math.sqrt(Math.max(30, graph.inputSum[target]));
    }
    this.fired = [];
    this.previousFired = [];
    this.tick = 0;
    this.paused = false;
    this.ms = 0;
    this.stimulation = new Map();
    this.program = null;
    this.groupRates = new Float32Array(graph.manifest.groups.length);
    this.groupCounts = new Uint32Array(this.groupRates.length);
    for (const g of graph.groupCodes) this.groupCounts[g]++;
    this.flow = new Float32Array(this.groupRates.length ** 2);
  }
  sense(sensors, now = performance.now()) {
    if (!this.program) throw Error('No program connected');
    this.program.receive(sensors, now);
  }
  connect(program = null) {
    if (
      program !== null &&
      (typeof program.id !== 'string' ||
        !/^[a-z][a-z0-9-]*$/.test(program.id) ||
        ['receive', 'isConnected', 'encode', 'update', 'snapshot', 'stop'].some(
          (name) => typeof program[name] !== 'function'
        ))
    )
      throw Error('Invalid program');
    this.program?.stop(this.tick);
    this.program = program;
    if (this.paused) this.program?.stop(this.tick);
  }
  stimulus(i, strength = 2) {
    if (
      !Number.isInteger(i) ||
      i < 0 ||
      i >= this.graph.n ||
      !Number.isFinite(strength) ||
      strength < 0 ||
      strength > 5
    )
      throw Error('Invalid stimulus');
    this.stimulation.set(i, Math.min(5, (this.stimulation.get(i) || 0) + strength));
  }
  observe(index, strength = 3) {
    if (this.paused) throw Error('Resume the simulation first');
    this.stimulus(index, strength);
    const targets = new Map(), graph = this.graph;
    for (let e = graph.offsets[index]; e < graph.offsets[index + 1]; e++) {
      const i = graph.targets[e];
      if (!targets.has(i)) targets.set(i, {index:i, label:graph.nodes[i].type || graph.nodes[i].id,
        synapses:0, weight:0, contribution:null, spikeTick:null, trace:[]});
      const target = targets.get(i);
      target.synapses += graph.counts[e];
      target.weight += this.weights[e];
    }
    this.experiment = {
      index, label:graph.nodes[index].type || graph.nodes[index].id,
      start:this.tick, end:this.tick + 80, sourceTick:null, deliveryTick:null, done:false,
      trace:[[this.tick, this.v[index] / (1 + this.adaptation[index])]],
      targets:[...targets.values()].sort((a,b) => b.synapses-a.synapses).slice(0,6)
    };
    return {index, start:this.tick};
  }
  recordExperiment() {
    const experiment = this.experiment;
    if (!experiment || experiment.done) return;
    const sample = (this.tick - experiment.start) % 4 === 0;
    const record = (index, trace) => {
      if (sample) trace.push([this.tick, this.v[index] / (1 + this.adaptation[index])]);
    };
    if (experiment.sourceTick === null && this.lastSpike[experiment.index] === this.tick)
      experiment.sourceTick = this.tick;
    record(experiment.index, experiment.trace);
    for (const target of experiment.targets) {
      if (experiment.deliveryTick !== null && target.spikeTick === null && this.lastSpike[target.index] === this.tick)
        target.spikeTick = this.tick;
      record(target.index, target.trace);
    }
    experiment.done = this.tick >= experiment.end;
  }
  probe(index) {
    const graph = this.graph;
    if (!Number.isInteger(index) || index < 0 || index >= graph.n) throw Error('Invalid index');
    const active = new Set(this.previousFired),
      contributions = [];
    let synaptic = 0;
    for (let p = graph.incomingOffsets[index]; p < graph.incomingOffsets[index + 1]; p++) {
      const edge = graph.incomingEdges[p],
        source = graph.sources[edge];
      if (!active.has(source)) continue;
      const value = this.weights[edge] * (this.recurrentScale ?? 1);
      synaptic += value;
      contributions.push({
        source,
        label: graph.nodes[source].type || graph.nodes[source].id,
        value,
        neuropil: graph.manifest.regions[graph.neuropils[edge]],
        synapses: graph.counts[edge]
      });
    }
    contributions.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    return {
      index,
      tick: this.tick,
      potential: this.v[index],
      threshold: 1 + this.adaptation[index],
      current: this.current[index],
      external: this.current[index] - synaptic,
      rate: this.rates[index],
      fired: this.fired.includes(index),
      refractory: this.refractory[index],
      contributions: contributions.slice(0, 6)
    };
  }
  recordDelivery() {
    const experiment = this.experiment;
    if (!experiment || experiment.done || experiment.sourceTick === null || experiment.deliveryTick !== null) return;
    experiment.deliveryTick = this.tick + 1;
    for (const target of experiment.targets) target.contribution = target.weight * this.recurrentScale;
  }
  step(now = performance.now()) {
    if (this.paused) return;
    const start = performance.now(),
      graph = this.graph;
    const connected = this.program?.isConnected(now) ?? false;
    this.current.fill(0);
    if (connected) this.program.encode(this, now);

    const groupCount = this.groupRates.length;
    for (let i = 0; i < this.flow.length; i++) this.flow[i] *= 0.92;
    this.recurrentScale =
      Math.min(1, (graph.n * 0.03) / Math.max(1, this.fired.length)) * (connected ? 1 : 0.5);
    for (const source of this.fired) {
      const from = graph.groupCodes[source];
      for (let edge = graph.offsets[source]; edge < graph.offsets[source + 1]; edge++) {
        const target = graph.targets[edge],
          weight = this.weights[edge] * this.recurrentScale;
        this.current[target] += weight;
        this.flow[from * groupCount + graph.groupCodes[target]] += Math.abs(weight);
      }
    }
    this.recordDelivery();
    for (const [index, strength] of this.stimulation) this.current[index] += strength;
    this.stimulation.clear();

    const fired = [];
    this.groupRates.fill(0);
    for (let i = 0; i < graph.n; i++) {
      this.rates[i] *= 0.92;
      this.adaptation[i] *= 0.987;
      if (this.refractory[i] > 0) {
        this.refractory[i]--;
        this.v[i] = 0;
      } else {
        this.v[i] = Math.max(-2, this.v[i] * 0.84 + Math.max(-3, Math.min(3, this.current[i])));
        if (this.v[i] >= 1 + this.adaptation[i]) {
          this.v[i] = 0;
          this.refractory[i] = 3;
          this.adaptation[i] += 0.16;
          this.rates[i]++;
          this.lastSpike[i] = this.tick + 1;
          fired.push(i);
        }
      }
      this.groupRates[graph.groupCodes[i]] += this.rates[i];
    }
    this.previousFired = this.fired;
    this.fired = fired;
    this.tick++;

    this.recordExperiment();

    this.program?.update(this, now);
    this.ms = performance.now() - start;
  }
  snapshot() {
    const now = performance.now();
    return {
      tick: this.tick,
      simulatedMs: this.tick * 10,
      stepMs: this.ms,
      monotonicMs: now,
      wallTime: Date.now(),
      paused: this.paused,
      spikes: this.fired.length,
      experiment: this.experiment || null,
      programId: this.program?.id ?? null,
      ...this.program?.snapshot(now),
      groups: this.graph.manifest.groups.map((name, i) => ({
        name,
        meanRate: this.groupRates[i] / Math.max(1, this.groupCounts[i]),
        population: this.groupCounts[i]
      })),
      flow: Array.from(this.flow),
      model: {
        dtMs: 10,
        decay: 0.84,
        threshold: '1 + spike adaptation',
        refractoryMs: 30,
        glutamate: 'assumed inhibitory',
        weights: `${this.gain} * syn_count / sqrt(total incoming synapses)`,
        adaptation: 'spike +0.16; decay 0.987 per step'
      }
    };
  }
}
