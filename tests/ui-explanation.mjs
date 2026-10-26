import assert from 'node:assert/strict';
import { explainProbe, updateActivityPanel } from '../FlyVisualizer/activity-panel.js';
import { groupLabel, strongestFlow } from '../FlyVisualizer/neural-labels.js';
assert.equal(
  explainProbe({ potential: 2, threshold: 1, current: 2, fired: true }).label,
  'Імпульс'
);
assert.equal(explainProbe({ potential: 2, threshold: 1, current: 2, fired: true }).ratio, 1);
assert.equal(explainProbe({ potential: -0.5, threshold: 1, current: -0.2 }).ratio, 0);
assert.equal(explainProbe({ potential: -0.5, threshold: 1, current: -0.2 }).label, 'Гальмування');
assert.equal(
  explainProbe({ potential: 0, threshold: 1, current: 1, refractory: 2 }).label,
  'Відновлюється'
);
assert.equal(
  explainProbe({ potential: 0.4, threshold: 1, current: 0.2 }).label,
  'Накопичує сигнал'
);
assert.equal(explainProbe({ potential: 0.4, threshold: 1, current: 0 }).label, 'Очікує');
assert.equal(groupLabel('sensory'), 'Сенсорні');
assert.equal(groupLabel('new_annotation'), 'new_annotation');
assert.equal(strongestFlow({}), '');
assert.equal(
  strongestFlow({ groups: [{ name: 'sensory' }, { name: 'optic' }], flow: [100, 0.2, 0.1, 100] }),
  'Сенсорні → Зорові'
);
assert.equal(explainProbe({ potential: 0.4, threshold: 1, current: -0.2 }).label, 'Гальмування');
const originals = { document: globalThis.document, devicePixelRatio: globalThis.devicePixelRatio };
try {
  let segments = 0;
  const context = {
    setTransform() {},
    beginPath() {
      segments = 0;
    },
    moveTo() {},
    lineTo() {
      segments++;
    },
    stroke() {}
  };
  const elements = new Map();
  globalThis.document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, { clientWidth: 100, getContext: () => context });
      return elements.get(id);
    }
  };
  globalThis.devicePixelRatio = 1;
  const renderer = { settings: { mode: 'activity' }, scale: 1, baseScale: 1, fps: 60 };
  const state = { groups: [], flow: [], spikes: 3, wallTime: 1 };
  updateActivityPanel(state, renderer);
  updateActivityPanel(state, renderer);
  assert.equal(segments, 0, 'Refreshing labels must not duplicate a timeline sample');
  updateActivityPanel({ ...state, wallTime: 2 }, renderer);
  assert.equal(segments, 1, 'A new frame must extend the timeline');
} finally {
  Object.assign(globalThis, originals);
}
console.log(
  'PASS: model-state explanations, refractory priority, threshold bar bounds and annotation labels.'
);
