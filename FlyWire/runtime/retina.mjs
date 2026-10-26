const clamp = (v, max) => Math.max(0, Math.min(max, v));

// Spatial bins of annotated photoreceptors, NOT measured ommatidial retinotopy.
export function retinalMap(nodes, visual) {
  const cells = Array.from({ length: 144 }, () => []);
  for (let eye = 0; eye < 2; eye++) {
    const indices = visual.filter((i) =>
      nodes[i].side === (eye ? 'right' : 'left') ||
      (!['left', 'right'].includes(nodes[i].side) && (nodes[i].position[0] >= 0 ? 1 : 0) === eye));
    indices.sort((a, b) => nodes[a].position[1] - nodes[b].position[1]);
    for (let row = 0; row < 9; row++) {
      const strip = indices.slice(Math.floor(row * indices.length / 9), Math.floor((row + 1) * indices.length / 9));
      strip.sort((a, b) => nodes[a].position[2] - nodes[b].position[2]);
      strip.forEach((index, k) => cells[eye * 72 + row * 8 + Math.floor(k * 8 / strip.length)].push(index));
    }
  }
  return cells;
}

export function retinalCell(s, point) {
  const dx = point.x - s.x, dy = point.y - s.y;
  const bearing = Math.atan2(dy, dx) - s.heading;
  const turn = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  if (Math.abs(turn) > 1.8) return -1;
  const eye = turn < 0 ? 0 : 1;
  const column = clamp(Math.floor((turn - (eye ? .9 : -.9) + .9) / 1.8 * 8), 7);
  const row = clamp(Math.floor(Math.log(Math.max(55, Math.hypot(dx, dy)) / 55) / Math.log(11) * 9), 8);
  return eye * 72 + row * 8 + column;
}

// Read actual postsynaptic populations; no extra neurons or decision network.
export function retinalReadouts(graph, cells) {
  return cells.map(pool => {
    const targets = new Set();
    for (const source of pool)
      for (let e = graph.offsets[source]; e < graph.offsets[source + 1]; e++)
        if (graph.nodes[graph.targets[e]].group !== 'sensory') targets.add(graph.targets[e]);
    return [...targets];
  });
}

export function populationRate(brain, pool) {
  return pool.reduce((sum, i) => sum + brain.rates[i], 0) / Math.max(1, pool.length);
}
