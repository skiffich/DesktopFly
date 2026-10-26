import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import { Brain } from './brain.mjs';

class GpuDevice {
  constructor(executable, shader, n, groups) {
    this.process = spawn(executable, [shader], {windowsHide:true, stdio:['pipe','pipe','pipe']});
    this.frame = Buffer.alloc(n * 32 + groups * groups * 4);
    this.message = Buffer.alloc(256);
    this.received = 0;
    this.diagnostics = '';
    this.started = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => this.fail(Error('GPU initialization timed out')),30000);
      this.start = {resolve:info => {clearTimeout(timeout);resolve(info);},
        reject:error => {clearTimeout(timeout);reject(error);}};
    });
    this.process.stderr.on('data', data => { this.diagnostics = (this.diagnostics + data).slice(-8192); });
    this.process.on('error', error => this.fail(error));
    this.process.on('exit', () => this.fail(Error(this.diagnostics || 'GPU engine exited')));
    this.process.stdin.on('error', error => this.fail(error));
    this.process.stdout.on('data', data => {
      try {
        while (data.length) {
          const count = Math.min(data.length, this.message.length - this.received);
          data.copy(this.message, this.received, 0, count);
          this.received += count; data = data.subarray(count);
          if (this.received !== this.message.length) continue;
          if (!this.info) {
            const length = this.message.readUInt32LE(12);
            if (this.message.toString('ascii',0,4) !== 'FWG1' || this.message.readUInt32LE(4) !== n || length > 240)
              throw Error('Invalid GPU handshake');
            this.info = {backend:'D3D11', device:this.message.toString('utf8',16,16+length), vendor:this.message.readUInt32LE(8)};
            this.start.resolve(this.info);
            this.message = this.frame;
          } else {
            if (!this.pending) throw Error('Unexpected GPU response');
            this.pending.resolve(this.frame); this.pending = null;
          }
          this.received = 0;
        }
      } catch (error) { this.fail(error); }
    });
  }
  fail(error) {
    if (this.error) return;
    this.error = error;
    this.start.reject(error); this.pending?.reject(error);
    this.process.kill();
  }
  write(data) {
    return new Promise((resolve,reject) => this.process.stdin.write(data, error => error ? reject(error) : resolve()));
  }
  request(packet) {
    if (this.error) return Promise.reject(this.error);
    if (this.pending) return Promise.reject(Error('Concurrent GPU step'));
    return new Promise((resolve,reject) => {
      const timeout = setTimeout(() => this.fail(Error('GPU step timed out')),15000);
      this.pending = {resolve:frame => {clearTimeout(timeout);resolve(frame);}, reject:error => {clearTimeout(timeout);reject(error);}};
      this.write(packet).catch(error => this.fail(error));
    });
  }
}

export class GpuBrain extends Brain {
  async initialize(root) {
    const local = name => {
      const path = realpathSync(resolve(root,name)), inside = relative(root,path);
      if (inside.startsWith('..') || isAbsolute(inside)) throw Error('GPU engine path outside workspace');
      return path;
    };
    const n = this.graph.n, edges = this.graph.targets.length, groups = this.groupRates.length;
    this.device = new GpuDevice(local('FlyWire/gpu/bin/FlyBrainGpu.exe'),local('FlyWire/gpu/brain.hlsl'),n,groups);
    this.device.started.catch(() => {});
    try {
      const header = Buffer.alloc(16);
      [0x31595746,n,edges,groups].forEach((v,i) => header.writeUInt32LE(v,i*4));
      const sources = new Uint32Array(edges), weights = new Float32Array(edges);
      for (let p=0;p<edges;p++) {
        const edge = this.graph.incomingEdges[p];
        sources[p] = this.graph.sources[edge]; weights[p] = this.weights[edge];
      }
      await this.device.write(header);
      for (const array of [this.graph.incomingOffsets,sources,weights,Uint32Array.from(this.graph.groupCodes)])
        await this.device.write(Buffer.from(array.buffer,array.byteOffset,array.byteLength));
      this.compute = await this.device.started;
      this.packet = Buffer.alloc(16 + n * 8);
      this.external = new Float32Array(this.packet.buffer,this.packet.byteOffset+16,n);
      this.impulses = new Float32Array(this.packet.buffer,this.packet.byteOffset+16+n*4,n);
    } catch (error) { this.dispose(); throw error; }
  }
  step(now = performance.now()) {
    if (this.paused) return Promise.resolve();
    if (!this.device || this.ready) return Promise.reject(Error('GPU engine not ready'));
    this.ready = this.runStep(now).finally(() => { this.ready = null; });
    return this.ready;
  }
  async runStep(now) {
    const start = performance.now(), program = this.program;
    const connected = program?.isConnected(now) ?? false;
    this.external.fill(0); this.impulses.fill(0);
    // Keep the last completed state readable while the device is working.
    const current = this.current;
    this.current = this.external;
    try { if (connected) program.encode(this,now); } finally { this.current = current; }
    for (const [index,strength] of this.stimulation) this.impulses[index] += strength;
    this.stimulation.clear();
    const scale = Math.min(1,this.graph.n * .03 / Math.max(1,this.fired.length)) * (connected ? 1 : .5);
    this.packet.writeUInt32LE(this.graph.n,0); this.packet.writeUInt32LE(this.tick+1,4);
    this.packet.writeFloatLE(scale,8); this.packet.writeUInt32LE(this.groupRates.length,12);
    const frame = await this.device.request(this.packet);
    this.recurrentScale = scale;
    const experiment = this.experiment;
    if (experiment && !experiment.done && experiment.sourceTick !== null && experiment.deliveryTick === null) {
      experiment.deliveryTick = this.tick+1;
      for (const target of experiment.targets) target.contribution = target.weight * scale;
    }
    const floats = new Float32Array(frame.buffer,frame.byteOffset,frame.byteLength/4);
    const integers = new Int32Array(frame.buffer,frame.byteOffset,frame.byteLength/4);
    const unsigned = new Uint32Array(frame.buffer,frame.byteOffset,frame.byteLength/4);
    this.previousFired = this.fired; this.fired = []; this.groupRates.fill(0);
    for (let i=0;i<this.graph.n;i++) {
      const p=i*8;
      this.v[i]=floats[p]; this.adaptation[i]=floats[p+1]; this.rates[i]=floats[p+2]; this.current[i]=floats[p+3];
      this.refractory[i]=unsigned[p+4]; this.lastSpike[i]=integers[p+5];
      if (unsigned[p+6]) this.fired.push(i);
      this.groupRates[this.graph.groupCodes[i]] += this.rates[i];
    }
    for (let i=0;i<this.flow.length;i++) this.flow[i]=this.flow[i]*.92 + unsigned[this.graph.n*8+i]/1024;
    this.tick++; this.recordExperiment();
    if (this.program === program) program?.update(this,now);
    this.ms = performance.now()-start;
  }
  snapshot() { return {...super.snapshot(),compute:this.compute}; }
  dispose() { this.device?.process.kill(); }
}
