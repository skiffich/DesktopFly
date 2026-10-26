import {
  readFileSync,
  openSync,
  readSync,
  writeSync,
  closeSync,
  realpathSync,
  lstatSync,
  existsSync,
  renameSync,
  writeFileSync
} from 'node:fs';
import { resolve, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arborPath } from '../runtime/arbor.mjs';
import { readArray } from '../runtime/binary.mjs';
const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..')),
  dir = realpathSync(resolve(root, 'derived/brain'));
if (relative(root, dir).startsWith('..')) throw Error('Unsafe data directory');
function file(name) {
  const p = resolve(dir, name);
  if (relative(dir, p).startsWith('..') || (existsSync(p) && lstatSync(p).isSymbolicLink()))
    throw Error('Unsafe data file');
  return p;
}
const offsets = readArray(file('skeleton-offsets.bin'), Uint32Array),
  anchors = readArray(file('positions.bin'), Float32Array),
  n = offsets.length / 2;
const source = openSync(file('skeleton-records.bin'), 'r'),
  outputs = ['morphology.bin', 'morphology-index.bin', 'morphology-path.bin'],
  handles = outputs.map((name) => openSync(file(name + '.curved.tmp'), 'w'));
function simplify(ids, xyz, tolerance) {
  if (ids.length < 3) return ids;
  const keep = new Uint8Array(ids.length);
  keep[0] = keep[ids.length - 1] = 1;
  const stack = [[0, ids.length - 1]],
    limit = tolerance * tolerance;
  while (stack.length) {
    const [a, b] = stack.pop(),
      u = ids[a] * 3,
      v = ids[b] * 3,
      dx = xyz[v] - xyz[u],
      dy = xyz[v + 1] - xyz[u + 1],
      dz = xyz[v + 2] - xyz[u + 2],
      norm = dx * dx + dy * dy + dz * dz;
    let far = limit,
      at = -1;
    for (let j = a + 1; j < b; j++) {
      const p = ids[j] * 3,
        x = xyz[p] - xyz[u],
        y = xyz[p + 1] - xyz[u + 1],
        z = xyz[p + 2] - xyz[u + 2],
        t = norm ? Math.max(0, Math.min(1, (x * dx + y * dy + z * dz) / norm)) : 0,
        d = (x - t * dx) ** 2 + (y - t * dy) ** 2 + (z - t * dz) ** 2;
      if (d > far) {
        far = d;
        at = j;
      }
    }
    if (at >= 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return ids.filter((_, i) => keep[i]);
}
let segments = 0,
  maximumDeviation = 0;
try {
  for (let i = 0; i < n; i++) {
    const count = offsets[i * 2 + 1],
      b = Buffer.allocUnsafe(count * 16);
    let at = 0;
    while (at < b.length) {
      const bytes = readSync(source, b, at, b.length - at, offsets[i * 2] * 16 + at);
      if (!bytes) throw Error('Truncated skeleton');
      at += bytes;
    }
    const path = arborPath(b, Array.from(anchors.subarray(i * 3, i * 3 + 3))),
      { xyz, previous, distances } = path;
    // Overview follows eight spatially distributed real tree paths. Full tree is served on selection.
    const children = new Uint32Array(count);
    for (const p of previous) if (p >= 0) children[p]++;
    const leaves = [];
    for (let v = 0; v < count; v++) if (!children[v] && previous[v] >= 0) leaves.push(v);
    const tips = [],
      nearest = new Float64Array(leaves.length).fill(Infinity);
    for (let round = 0; round < Math.min(8, leaves.length); round++) {
      let best = -1,
        score = -1;
      for (let j = 0; j < leaves.length; j++) {
        const v = leaves[j];
        if (round) {
          const u = tips.at(-1),
            d =
              (xyz[v * 3] - xyz[u * 3]) ** 2 +
              (xyz[v * 3 + 1] - xyz[u * 3 + 1]) ** 2 +
              (xyz[v * 3 + 2] - xyz[u * 3 + 2]) ** 2;
          nearest[j] = Math.min(nearest[j], d);
        }
        const value = round ? nearest[j] : distances[v];
        if (value > score) {
          score = value;
          best = v;
        }
      }
      if (best < 0 || tips.includes(best)) break;
      tips.push(best);
    }
    const chains = [],
      used = new Uint8Array(count);
    for (const tip of tips) {
      const chain = [];
      let v = tip;
      while (v >= 0) {
        chain.push(v);
        if (used[v]) break;
        used[v] = 1;
        v = previous[v];
      }
      if (chain.length > 1) chains.push(chain);
    }
    const tolerance = 3000;
    maximumDeviation = Math.max(maximumDeviation, tolerance);
    const simplified = chains.map((chain) => simplify(chain, xyz, tolerance));
    const size = simplified.reduce((sum, ids) => sum + (ids.length - 1) * 2, 0),
      positions = new Float32Array(size * 3),
      owners = new Uint32Array(size).fill(i),
      paths = new Float32Array(size);
    let cursor = 0;
    for (const ids of simplified)
      for (let j = 1; j < ids.length; j++)
        for (const v of [ids[j - 1], ids[j]]) {
          positions.set(xyz.subarray(v * 3, v * 3 + 3), cursor * 3);
          paths[cursor++] = distances[v];
        }
    for (const [k, data] of [positions, owners, paths].entries())
      writeSync(handles[k], Buffer.from(data.buffer));
    segments += size / 2;
    if (i % 10000 === 0) console.log(`${i}/${n} arbors · ${segments} curved segments`);
  }
} finally {
  closeSync(source);
  handles.forEach(closeSync);
}
outputs.forEach((name) => renameSync(file(name + '.curved.tmp'), file(name)));
const meta = JSON.parse(readFileSync(file('morphology.json'), 'utf8'));
Object.assign(meta, {
  segments,
  overviewSegments: segments,
  overview: 'eight curved tree paths per neuron',
  overviewMethod:
    'eight spatially distributed tree paths per neuron; curves simplified within 3000 nm; full tree on selection',
  maxDeviationNm: maximumDeviation
});
writeFileSync(file('morphology.json'), JSON.stringify(meta, null, 2));
console.log(`Saved ${segments} segments, curved LOD paths saved.`);
