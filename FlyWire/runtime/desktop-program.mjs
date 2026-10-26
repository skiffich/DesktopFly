import { Embodiment } from './desktop-behavior.mjs';
import { retinalMap, retinalCell } from './retina.mjs';
const finite = (value, limit = 1e6) => Number.isFinite(value) && Math.abs(value) <= limit;
const unitArray = (value) =>
  Array.isArray(value) && value.length === 144 && value.every((v) => finite(v, 1) && v >= 0);
function bounds(value) {
  if (
    !value ||
    !['left', 'right', 'top', 'bottom'].every((key) => finite(value[key])) ||
    value.left >= value.right ||
    value.top >= value.bottom
  )
    throw Error('Invalid bounds');
  return Object.fromEntries(['left', 'right', 'top', 'bottom'].map((key) => [key, value[key]]));
}
export function validateSensors(value) {
  if (!value || !['x', 'y', 'cursorX', 'cursorY', 'heading'].every((key) => finite(value[key])))
    throw Error('Invalid sensor coordinates');
  const area = bounds(value.bounds),
    movement = bounds(value.movementBounds || area);
  if (
    movement.left < area.left ||
    movement.right > area.right ||
    movement.top < area.top ||
    movement.bottom > area.bottom
  )
    throw Error('Invalid movement bounds');
  if (!unitArray(value.retina) || (value.motion != null && !unitArray(value.motion)))
    throw Error('Invalid retina or motion map');
  const eyeKeys = ['eyes', 'lightOn', 'lightOff'];
  const hasEyes = eyeKeys.some((key) => value[key] != null);
  if (hasEyes && !eyeKeys.every((key) => unitArray(value[key]))) throw Error('Invalid eye channels');
  if (value.cursorSpeed != null && (!finite(value.cursorSpeed, 20000) || value.cursorSpeed < 0))
    throw Error('Invalid cursor speed');
  const kinds = ['bin', 'shelter', 'edge', 'surface', 'window', 'visual-line'];
  if (!Array.isArray(value.places) || value.places.length > 128) throw Error('Invalid places');
  const places = value.places.map((place) => {
    if (!place || !finite(place.x) || !finite(place.y) || !kinds.includes(place.kind))
      throw Error('Invalid place');
    const result = { x: place.x, y: place.y, kind: place.kind };
    if (place.x1 != null || place.x2 != null) {
      if (
        !finite(place.x1) ||
        !finite(place.x2) ||
        place.x2 - place.x1 < 16 ||
        place.x1 < area.left ||
        place.x2 > area.right
      )
        throw Error('Invalid surface span');
      result.x1 = place.x1;
      result.x2 = place.x2;
    }
    if (place.strength != null) {
      if (!finite(place.strength, 1) || place.strength < 0)
        throw Error('Invalid surface confidence');
      result.strength = place.strength;
    }
    if (place.full != null) {
      if (typeof place.full !== 'boolean') throw Error('Invalid bin state');
      result.full = place.full;
    }
    return result;
  });
  return {
    x: value.x,
    y: value.y,
    cursorX: value.cursorX,
    cursorY: value.cursorY,
    heading: value.heading,
    bounds: area,
    movementBounds: movement,
    retina: value.retina.slice(),
    eyes: hasEyes ? value.eyes.slice() : null,
    lightOn: hasEyes ? value.lightOn.slice() : null,
    lightOff: hasEyes ? value.lightOff.slice() : null,
    motion: value.motion?.slice() || Array(144).fill(0),
    cursorSpeed: finite(value.cursorSpeed, 20000) ? Math.max(0, value.cursorSpeed) : 0,
    places,
    paused: value.paused === true,
    dead: value.dead === true
  };
}

export class DesktopProgram {
  constructor(graph) {
    this.id = 'desktop';
    this.graph = graph;
    this.visual = [];
    this.mechanosensory = [];
    this.olfactory = [];
    this.gustatory = [];
    this.reward = [];
    this.aversion = [];
    this.compass = [];
    this.outputs = { left: [], right: [], central: [] };
    this.lastSensors = null;
    this.sensorTime = -Infinity;
    for (const [index, node] of graph.nodes.entries()) {
      if (node.group === 'sensory') {
        if (node.class === 'visual') this.visual.push(index);
        if (node.class === 'mechanosensory') this.mechanosensory.push(index);
        if (node.class === 'olfactory') this.olfactory.push(index);
        if (node.class === 'gustatory') this.gustatory.push(index);
      }
      if (node.class === 'DAN' && node.type?.startsWith('PAM')) this.reward.push(index);
      if (node.class === 'DAN' && node.type?.startsWith('PPL1')) this.aversion.push(index);
      if (node.type === 'EPG') this.compass.push(index);
      if (node.group === 'descending')
        this.outputs[
          node.side === 'left' ? 'left' : node.side === 'right' ? 'right' : 'central'
        ].push(index);
    }
    this.motor = { left: 0, right: 0, central: 0 };
    this.retinalCells = retinalMap(graph.nodes, this.visual);
    this.retinalSummary = this.retinalCells.map((pool) => ({ count: pool.length, neurons: pool.slice(0, 3) }));
    this.body = new Embodiment();
    this.stop(0, 'Очікування сенсорів');
  }
  receive(sensors, now = performance.now()) {
    this.lastSensors = validateSensors(sensors);
    this.sensorTime = now;
  }
  isConnected(now) {
    const s = this.lastSensors;
    return !!s && now - this.sensorTime < 1000 && !s.paused && !s.dead;
  }
  stop(tick, reason = 'Немає свіжих сенсорів') {
    this.action = {
      vx: 0,
      vy: 0,
      heading: 0,
      land: false,
      mode: 'offline',
      brainTick: tick,
      reason
    };
  }
  salience(brain, s, point) {
    const pool = this.retinalCells[retinalCell(s, point)] || [];
    return pool.reduce((sum, i) => sum + brain.rates[i], 0) / Math.max(1, pool.length);
  }
  encode(brain, now) {
    const s = this.lastSensors;
    const p = this.body.perceive(s, now, (place) => this.salience(brain, s, place));
    p.cursorCell = p.cursorVisible ? retinalCell(s, {x: s.cursorX, y: s.cursorY}) : -1;
    this.encoding = p;
    for (const [cell, pool] of this.retinalCells.entries()) {
      const light = s.eyes?.[cell] ?? s.retina[cell];
      const on = s.lightOn?.[cell] ?? 0, off = s.lightOff?.[cell] ?? 0;
      for (const i of pool) {
        const pulse = (brain.tick + i * 13) % 37 < 12 ? 1 : .18;
        const cursor = cell === p.cursorCell ? .9 : 0;
        brain.current[i] += (.18 + light * .7 + (on + off) * 2 + cursor) * pulse;
      }
    }
    const alarm = Math.max(p.threat, p.wallThreat * 0.5);
    for (let k = 0; k < this.mechanosensory.length; k++)
      if ((brain.tick + k) % 11 < 4) brain.current[this.mechanosensory[k]] += alarm * 0.65;
    const sniff = this.body.mode === 'sniff';
    const odor = Math.max(p.cursorOdor * .6, p.binOdor, sniff ? .35 : 0);
    const drive = (pool, strength) => {
      for (const i of pool)
        if ((i + brain.tick) % 17 < 4) brain.current[i] += strength;
    };
    drive(this.olfactory, odor * 1.1);
    drive(this.gustatory, sniff ? .9 : 0);
    drive(this.reward, p.reward * .8);
    drive(this.aversion, alarm * .9);
    // Annotated EPG cells carry a synthetic heading code into the actual graph.
    this.compass.forEach((i, k) => {
      const direction = k / this.compass.length * Math.PI * 2;
      brain.current[i] += Math.max(0, Math.cos(s.heading - direction)) * .4;
    });
  }
  update(brain, now) {
    const sensors = this.lastSensors,
      connected = this.isConnected(now);
    for (const side of ['left', 'right', 'central']) {
      const pool = this.outputs[side];
      const instant = pool.reduce((sum, i) => sum + brain.rates[i], 0) / Math.max(1, pool.length);
      this.motor[side] = pool.length ? this.motor[side] * 0.95 + instant * 0.05 : 0;
    }
    if (connected)
      this.action = {
        ...this.body.command(sensors, this.encoding, this.motor, now),
        brainTick: brain.tick
      };
    else this.stop(brain.tick, sensors?.paused ? 'Пауза мушки' : undefined);
    this.engagement = Object.fromEntries(
      ['visual', 'olfactory', 'gustatory', 'mechanosensory', 'reward', 'aversion', 'compass'].map((name) => {
        const pool = this[name];
        return [name, { total: pool.length, active: pool.reduce((sum, i) => sum + (brain.rates[i] > .01 ? 1 : 0), 0) }];
      })
    );
  }
  snapshot(now) {
    const s = this.lastSensors;
    return {
      outputs: this.motor,
      action: this.action,
      encoding: this.encoding || null,
      engagement: this.engagement || {},
      behaviorEvents: this.body.events.slice(),
      desktop: s
        ? {
            connected: now - this.sensorTime < 1000,
            x: s.x,
            y: s.y,
            cursorX: s.cursorX,
            cursorY: s.cursorY,
            heading: s.heading,
            bounds: s.bounds,
            movementBounds: s.movementBounds,
            places: s.places,
            retina: s.retina,
            eyes: s.eyes,
            lightOn: s.lightOn,
            lightOff: s.lightOff,
            retinalCells: this.retinalSummary,
            motion: s.motion,
            dead: s.dead,
            paused: s.paused,
            sensorAgeMs: Math.round(now - this.sensorTime)
          }
        : { connected: false }
    };
  }
}
