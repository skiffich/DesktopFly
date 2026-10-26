import { Embodiment } from './desktop-behavior.mjs';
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
    if(place.full!=null){if(typeof place.full!=='boolean')throw Error('Invalid bin state');result.full=place.full;}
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
    this.outputs = { left: [], right: [], central: [] };
    this.lastSensors = null;
    this.sensorTime = -Infinity;
    for (const [index, node] of graph.nodes.entries()) {
      if (node.group === 'sensory') {
        if (node.class === 'visual') this.visual.push(index);
        if (node.class === 'mechanosensory') this.mechanosensory.push(index);
        if (['olfactory', 'gustatory'].includes(node.class)) this.olfactory.push(index);
      }
      if (node.group === 'descending')
        this.outputs[
          node.side === 'left' ? 'left' : node.side === 'right' ? 'right' : 'central'
        ].push(index);
    }
    this.motor = { left: 0, right: 0, central: 0 };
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
    const x = Math.max(
      0,
      Math.min(15, Math.floor(((point.x - s.bounds.left) / (s.bounds.right - s.bounds.left)) * 16))
    );
    const y = Math.max(
      0,
      Math.min(8, Math.floor(((point.y - s.bounds.top) / (s.bounds.bottom - s.bounds.top)) * 9))
    );
    let sum = 0,
      count = 0;
    for (let channel = y * 16 + x; channel < this.visual.length; channel += 144) {
      sum += brain.rates[this.visual[channel]];
      count++;
    }
    return sum / Math.max(1, count);
  }
  encode(brain, now) {
    const s = this.lastSensors;
    const p = this.body.perceive(s, now, (place) => this.salience(brain, s, place));
    this.encoding = p;
    const targetX = Math.max(
        1,
        Math.min(
          14,
          Math.floor(((this.body.goal.x - s.bounds.left) / (s.bounds.right - s.bounds.left)) * 16)
        )
      ),
      targetY = Math.max(
        1,
        Math.min(
          7,
          Math.floor(((this.body.goal.y - s.bounds.top) / (s.bounds.bottom - s.bounds.top)) * 9)
        )
      );
    for (let k = 0; k < this.visual.length; k++) {
      const i = this.visual[k],
        channel = k % 144,
        side = this.graph.sides[i] || (k % 2 ? 1 : -1),
        pixel = s.retina[channel],
        contrast = Math.abs(pixel - s.retina[(channel + 1) % 144]),
        directional = Math.max(0, (side * p.desiredTurn) / Math.PI);
      // Distinct receptive channels and staggered drive prevent synchronized retina floods.
      const pulse = (brain.tick + k * 13) % 37 < 12 ? 1 : 0.18;
      const attention =
        Math.abs((channel % 16) - targetX) <= 1 && Math.abs(Math.floor(channel / 16) - targetY) <= 1
          ? 0.6
          : 0;
      brain.current[i] +=
        (0.32 +
          pixel * 0.65 +
          contrast * 0.8 +
          s.motion[channel] * 1.8 +
          directional * 1.1 +
          p.threat * 0.9 +
          p.wallThreat * 0.3 +
          attention) *
        pulse;
    }
    const alarm = Math.max(p.threat, p.wallThreat * 0.5);
    for (let k = 0; k < this.mechanosensory.length; k++)
      if ((brain.tick + k) % 11 < 4) brain.current[this.mechanosensory[k]] += alarm * 0.65;
    if (this.body.mode === 'sniff')
      for (let k = 0; k < this.olfactory.length; k++)
        if ((k + brain.tick) % 17 < 4) brain.current[this.olfactory[k]] += 0.8;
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
  }
  snapshot(now) {
    const s = this.lastSensors;
    return {
      outputs: this.motor,
      action: this.action,
      encoding: this.encoding || null,
      behaviorEvents: this.body.events.slice(),
      desktop: s
        ? {
            connected: now - this.sensorTime < 1000,
            x: s.x,
            y: s.y,
            bounds: s.bounds,
            movementBounds: s.movementBounds,
            places: s.places,
            retina: s.retina,
            motion: s.motion,
            dead: s.dead,
            paused: s.paused,
            sensorAgeMs: Math.round(now - this.sensorTime)
          }
        : { connected: false }
    };
  }
}
