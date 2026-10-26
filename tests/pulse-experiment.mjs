import assert from 'node:assert/strict';
import { Brain } from '../FlyWire/runtime/brain.mjs';
import { experimentStatus } from '../FlyVisualizer/pulse-experiment.js';
function fixture() {
  const n=40;
  const graph={n, nodes:Array.from({length:n},(_,i)=>({type:'N'+i})),
    manifest:{groups:['central']}, groupCodes:new Uint8Array(n),
    offsets:Uint32Array.from({length:n+1},(_,i)=>i===0?0:i<=2?2:3),
    sources:Uint32Array.of(0,0,2), targets:Uint32Array.of(1,1,1), counts:Uint32Array.of(80,20,100),
    transmitters:new Uint8Array(n), inputSum:new Float32Array(n).fill(200)};
  graph.transmitters[2]=2;
  return new Brain(graph);
}
for (const [index, sign] of [[0,1],[2,-1]]) {
  const brain=fixture();
  brain.observe(index,3);
  assert.equal(brain.experiment.targets.length,1,'Parallel synaptic records aggregate by target');
  assert.equal(brain.experiment.targets[0].synapses,100);
  assert.equal(brain.experiment.targets[0].contribution,null);
  brain.step(0);
  assert.equal(brain.experiment.sourceTick,1);
  assert.equal(brain.experiment.deliveryTick,null,'Propagation follows the source spike on the next step');
  brain.step(10);
  const target=brain.experiment.targets[0];
  assert.equal(brain.experiment.deliveryTick,2);
  assert.ok(target.contribution*sign>0);
  assert.ok(Math.abs(target.contribution-brain.weights[index===0?0:2]*brain.recurrentScale*(index===0?1.25:1))<1e-6);
  assert.equal(target.spikeTick,sign===1?2:null);
  for(let tick=2;tick<80;tick++)brain.step(tick*10);
  assert.equal(brain.experiment.done,true);
  assert.equal(brain.experiment.trace.length,21);
  assert.equal(target.trace.length,20);
  if(sign<0)assert.ok(target.trace.some(([,v])=>v<0),'Inhibitory potentials remain visible');
  const recorded=JSON.stringify(brain.experiment);
  for(let tick=80;tick<100;tick++)brain.step(tick*10);
  assert.equal(JSON.stringify(brain.experiment),recorded,'Completed recording is immutable');
  assert.equal(experimentStatus(brain.experiment),'Відгук записано');
}
const brain=fixture();
const background=fixture();
background.v[1]=2;
background.observe(0,3);background.step(0);background.step(10);
assert.equal(background.lastSpike[1],1);
assert.equal(background.experiment.targets[0].spikeTick,null,'Earlier background firing must not be attributed to signal delivery');
assert.ok(background.experiment.targets[0].contribution>0,'A positive contribution need not trigger a spike');
for(const [index,strength] of [[-1,3],[40,3],[NaN,3],['0',3],[0,Infinity],[0,6]])
  assert.throws(()=>brain.observe(index,strength));
assert.equal(brain.experiment,undefined);assert.equal(brain.stimulation.size,0);
brain.paused=true;assert.throws(()=>brain.observe(0,3));
assert.equal(brain.stimulation.size,0);
brain.paused=false;brain.observe(3,0);
for(let tick=0;tick<80;tick++)brain.step(tick*10);
assert.equal(brain.experiment.targets.length,0);
assert.equal(brain.experiment.sourceTick,null);
assert.equal(experimentStatus(brain.experiment),'Нейрон не спрацював');
assert.equal(experimentStatus({done:false}),'Спостерігаємо…');
console.log('PASS: recorded excitation/inhibition, exact synaptic contribution, delivery/firing order, bounded traces, no response, pause and invalid requests.');
