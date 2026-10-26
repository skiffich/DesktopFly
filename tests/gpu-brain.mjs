import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { Brain } from '../FlyWire/runtime/brain.mjs';
import { GpuBrain } from '../FlyWire/runtime/gpu-brain.mjs';
import { Connectome } from '../FlyWire/runtime/connectome.mjs';
import { DesktopProgram } from '../FlyWire/runtime/desktop-program.mjs';
const root=resolve(import.meta.dirname,'..');
const n=40, graph={n,nodes:Array.from({length:n},(_,i)=>({type:'N'+i})),
  manifest:{groups:['central']},groupCodes:new Uint8Array(n),
  offsets:Uint32Array.from({length:n+1},(_,i)=>i===0?0:i<=2?2:3),
  incomingOffsets:Uint32Array.from({length:n+1},(_,i)=>i<=1?0:3),incomingEdges:Uint32Array.of(0,1,2),
  sources:Uint32Array.of(0,0,2),targets:Uint32Array.of(1,1,1),counts:Uint32Array.of(80,20,100),
  transmitters:new Uint8Array(n),inputSum:new Float32Array(n).fill(200)};
graph.transmitters[2]=2;
const cpu=new Brain(graph),gpu=new GpuBrain(graph);
try {
  await gpu.initialize(root);
  console.log('Actual compute device:',gpu.compute.device);
  assert.equal(gpu.compute.backend,'D3D11');
  assert.ok(!/software|basic render|warp/i.test(gpu.compute.device));
  cpu.observe(0,3);gpu.observe(0,3);
  for(let tick=0;tick<100;tick++) {
    if(tick===30){cpu.stimulus(2,3);gpu.stimulus(2,3);}
    cpu.step(tick*10);await gpu.step(tick*10);
    assert.deepEqual(gpu.fired,cpu.fired);
    for(const field of ['v','rates','adaptation','current'])
      for(let i=0;i<n;i++)assert.ok(Math.abs(gpu[field][i]-cpu[field][i])<1e-5,field+' '+i);
    assert.deepEqual(gpu.lastSpike,cpu.lastSpike);
  }
  assert.equal(gpu.experiment.sourceTick,cpu.experiment.sourceTick);
  assert.equal(gpu.experiment.targets[0].spikeTick,cpu.experiment.targets[0].spikeTick);
  gpu.paused=true;const tick=gpu.tick;await gpu.step(1000);assert.equal(gpu.tick,tick);
  gpu.paused=false;
  gpu.connect({id:'invalid',receive(){},isConnected(){return true;},encode(brain){brain.current[0]=NaN;},
    update(){},snapshot(){return {};},stop(){}});
  await assert.rejects(gpu.step(1010),/Invalid GPU input/);
  assert.equal(gpu.tick,tick,'A failed GPU step must not advance or fall back to CPU');
} finally {gpu.dispose();}

const invalid=new GpuBrain({...graph,incomingOffsets:new Uint32Array(n+1)});
try {await assert.rejects(invalid.initialize(root),/Invalid incoming offsets/);} finally {invalid.dispose();}

const full=new GpuBrain(new Connectome(resolve(root,'FlyWire/derived/brain')));
try {
  await full.initialize(root);full.connect(new DesktopProgram(full.graph));
  const sensors={x:500,y:400,cursorX:1600,cursorY:800,heading:0,
    bounds:{left:0,top:0,right:1920,bottom:1080},retina:Array(144).fill(.4),places:[]};
  const start=performance.now();
  for(let tick=0;tick<100;tick++){full.sense(sensors,tick*10);await full.step(tick*10);}
  assert.ok(full.fired.length>0);assert.ok(full.program.action.drive>0);
  console.log('Full connectome:',full.graph.n,'neurons,',full.graph.targets.length,'edges;',
    ((performance.now()-start)/100).toFixed(2),'ms per GPU step including transfer/readout');
  full.connect(null);
  for(let tick=0;tick<300;tick++)await full.step(10000+tick*10);
  assert.equal(full.fired.length,0,'No permanent recurrent excitation after inputs end');
} finally {full.dispose();}
console.log('PASS: hardware GPU execution; CPU reference parity; spike recording; pause; full-connectome motor loop and input decay.');
