import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  english,
  t,
  getLanguage,
  setLanguage,
  installLanguageSwitch
} from '../FlyVisualizer/i18n.js';
import { explainProbe } from '../FlyVisualizer/activity-panel.js';
import { groupLabel } from '../FlyVisualizer/neural-labels.js';
import { placeName } from '../FlyVisualizer/programs/desktop.js';

const html = ['index.html', 'programs/desktop.html']
  .map((file) => readFileSync(new URL('../FlyVisualizer/' + file, import.meta.url), 'utf8'))
  .join('\n');
for (const pattern of [/>([^<>]+)</g, /(?:title|aria-label|placeholder)="([^"]+)"/g]) {
  for (const match of html.matchAll(pattern)) {
    const text = match[1].trim().replace(/\s+/g, ' ');
    if (/[\u0400-\u04ff]/.test(text))
      assert.ok(Object.hasOwn(english, text), 'Missing static translation: ' + text);
  }
}
for (const [source, translation] of Object.entries(english)) {
  assert.deepEqual(
    new Set(source.match(/\{\d+\}/g)),
    new Set(translation.match(/\{\d+\}/g)),
    'Placeholder mismatch: ' + source
  );
}
for (const file of [
  'app.js',
  'brain-view.js',
  'program-tabs.js',
  'programs/desktop.js',
  'activity-panel.js',
  'pulse-experiment.js',
  'neural-labels.js',
  'circuit.js',
  'renderer.js'
]) {
  const source = readFileSync(new URL('../FlyVisualizer/' + file, import.meta.url), 'utf8');
  for (const match of source.matchAll(/\bt\(\s*'((?:\\.|[^'\\])*)'/g))
    assert.ok(Object.hasOwn(english, match[1]), 'Missing dynamic translation: ' + match[1]);
  for (const match of source.matchAll(/`(?:\\.|[^`\\])*`/g))
    assert.ok(!/[\u0400-\u04ff]/.test(match[0]), 'Untranslated template: ' + file);
}
setLanguage('en');
assert.equal(t('Мозок'), 'Brain');
assert.equal(t('Ділянка {0}', 0), 'Region 0');
assert.equal(t('PS180'), 'PS180');
assert.equal(groupLabel('sensory'), 'Sensory');
assert.equal(groupLabel('new_annotation'), 'new_annotation');
assert.equal(placeName('bin'), 'Recycle bin');
assert.equal(explainProbe({ potential: 1, threshold: 1, current: 1, fired: true }).label, 'Spike');
setLanguage('unsupported');
assert.equal(getLanguage(), 'uk');
assert.equal(t('Мозок'), 'Мозок');
assert.equal(placeName('bin'), 'Кошик');

// Minimal DOM checks ensure text translation preserves controls and storage denial is harmless.
const originals = {
  document: globalThis.document,
  window: globalThis.window,
  localStorage: globalThis.localStorage
};
try {
  const node = { nodeValue: 'Мозок', parentElement: { tagName: 'BUTTON' } };
  const attributes = { 'aria-label': 'Мова' };
  const element = {
    hasAttribute: (name) => name in attributes,
    getAttribute: (name) => attributes[name],
    setAttribute: (name, value) => {
      attributes[name] = value;
    }
  };
  const select = { value: 'uk' };
  let events = 0;
  globalThis.document = {
    documentElement: { lang: 'uk' },
    body: {},
    createTreeWalker() {
      let done = false;
      return {
        currentNode: node,
        nextNode() {
          if (done) return false;
          done = true;
          return true;
        }
      };
    },
    querySelectorAll: () => [element],
    getElementById: () => select
  };
  globalThis.window = {
    dispatchEvent: () => {
      events++;
    }
  };
  globalThis.localStorage = {
    getItem() {
      throw Error('Storage disabled');
    },
    setItem() {
      throw Error('Storage disabled');
    }
  };
  installLanguageSwitch();
  select.value = 'en';
  select.onchange();
  assert.equal(node.nodeValue, 'Brain');
  assert.equal(attributes['aria-label'], 'Language');
  assert.equal(document.documentElement.lang, 'en');
  select.value = 'uk';
  select.onchange();
  assert.equal(node.nodeValue, 'Мозок');
  assert.equal(attributes['aria-label'], 'Мова');
  assert.equal(events, 2);
  node.nodeValue = '  Тип або\n  ID нейрона  ';
  select.value = 'en';
  select.onchange();
  assert.equal(node.nodeValue, '  Neuron type or ID  ');
  select.value = 'uk';
  select.onchange();
  assert.equal(node.nodeValue, '  Тип або ID нейрона  ');
  node.nodeValue = 'Не вдалося завантажити нейрон: HTTP 404';
  select.value = 'en';
  select.onchange();
  assert.equal(node.nodeValue, 'Could not load neuron: HTTP 404');
  select.value = 'uk';
  select.onchange();
  assert.equal(node.nodeValue, 'Не вдалося завантажити нейрон: HTTP 404');
  node.nodeValue = 'Мозок';
  const stored = new Map([['flywire.language', 'en']]);
  globalThis.localStorage = {
    getItem: (key) => stored.get(key),
    setItem: (key, value) => stored.set(key, value)
  };
  installLanguageSwitch();
  assert.equal(getLanguage(), 'en');
  assert.equal(select.value, 'en');
  select.value = 'uk';
  select.onchange();
  assert.equal(stored.get('flywire.language'), 'uk');
} finally {
  Object.assign(globalThis, originals);
  setLanguage('uk');
}
console.log(
  'PASS: static coverage, placeholders, dynamic labels, fallback, safe text, UK/EN round-trip and storage persistence/failure.'
);
