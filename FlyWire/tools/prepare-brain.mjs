import {
  createReadStream,
  readFileSync,
  writeFileSync,
  mkdirSync,
  realpathSync,
  lstatSync
} from 'node:fs';
import { resolve, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const destination = resolve(root, 'derived/brain');
mkdirSync(destination, { recursive: true });
if (
  lstatSync(destination).isSymbolicLink() ||
  relative(root, realpathSync(destination)).startsWith('..')
)
  throw Error('Unsafe output directory');
function save(name, data) {
  const path = resolve(destination, name);
  if (isAbsolute(relative(destination, path)) || relative(destination, path).startsWith('..'))
    throw Error('Unsafe path');
  try {
    if (lstatSync(path).isSymbolicLink()) throw Error('Output symlink');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  writeFileSync(path, data);
}
async function* rows(name) {
  const source = createReadStream(resolve(root, 'raw', name)),
    gunzip = createGunzip();
  source.on('error', (e) => gunzip.destroy(e));
  source.pipe(gunzip);
  const lines = createInterface({ input: gunzip, crlfDelay: Infinity });
  try {
    for await (const line of lines) yield line;
  } finally {
    source.destroy();
    gunzip.destroy();
    lines.close();
  }
}
const ntCodes = { ACH: 1, GABA: 2, GLUT: 3, DA: 4, SER: 5, OCT: 6 };
const raw = readFileSync(resolve(root, 'raw/neuron_annotations_v2.1.0.tsv'), 'utf8')
    .trimEnd()
    .split(/\r?\n/),
  header = raw.shift().split('\t'),
  column = (name) => header.indexOf(name);
const nodes = raw.map((line) => {
  const v = line.split('\t'),
    get = (name) => v[column(name)] || '';
  return {
    id: get('root_id'),
    type: get('cell_type') || get('hemibrain_type'),
    group: get('super_class'),
    class: get('cell_class'),
    subclass: get('cell_sub_class'),
    side: get('side'),
    flow: get('flow'),
    nt: get('top_nt'),
    position: [Number(get('pos_x')) * 4, Number(get('pos_y')) * 4, Number(get('pos_z')) * 40],
    positionKind: 'anchor',
    soma:
      get('soma_x') && get('soma_x') !== 'NA'
        ? [Number(get('soma_x')) * 4, Number(get('soma_y')) * 4, Number(get('soma_z')) * 40]
        : null
  };
});
const index = new Map(nodes.map((n, i) => [n.id, i]));
if (
  nodes.length !== 139255 ||
  index.size !== nodes.length ||
  nodes.some((n) => !/^\d{18}$/.test(n.id) || !n.position.every(Number.isFinite))
)
  throw Error('Unexpected annotation release or coordinates');
const n = nodes.length,
  outdegree = new Uint32Array(n),
  indegree = new Uint32Array(n),
  inputSum = new Float32Array(n),
  regions = [],
  regionIndex = new Map();
let edgeCount = 0,
  synapses = 0,
  skipped = 0;
console.log('Counting complete, unthresholded connectivity…');
let columns;
for await (const line of rows('connections_no_threshold.csv.gz')) {
  if (!columns) {
    columns = line.split(',');
    if (columns.join(',') !== 'pre_root_id,post_root_id,neuropil,syn_count,nt_type')
      throw Error('Unexpected connections columns');
    continue;
  }
  const [a, b, region, count] = line.split(','),
    s = index.get(a),
    t = index.get(b),
    weight = Number(count);
  if (s === undefined || t === undefined) {
    skipped++;
    continue;
  }
  if (!Number.isSafeInteger(weight) || weight <= 0) throw Error('Invalid synapse count');
  if (!regionIndex.has(region)) {
    regionIndex.set(region, regions.length);
    regions.push(region);
  }
  outdegree[s]++;
  indegree[t]++;
  inputSum[t] += weight;
  edgeCount++;
  synapses += weight;
}
const offsets = new Uint32Array(n + 1),
  incomingOffsets = new Uint32Array(n + 1);
for (let i = 0; i < n; i++) {
  offsets[i + 1] = offsets[i] + outdegree[i];
  incomingOffsets[i + 1] = incomingOffsets[i] + indegree[i];
}
const targets = new Uint32Array(edgeCount),
  sources = new Uint32Array(edgeCount),
  counts = new Uint32Array(edgeCount),
  neuropils = new Uint16Array(edgeCount),
  incomingEdges = new Uint32Array(edgeCount),
  cursor = offsets.slice(),
  incomingCursor = incomingOffsets.slice();
let first = true;
for await (const line of rows('connections_no_threshold.csv.gz')) {
  if (first) {
    first = false;
    continue;
  }
  const [a, b, region, count] = line.split(','),
    s = index.get(a),
    t = index.get(b);
  if (s === undefined || t === undefined) continue;
  const e = cursor[s]++;
  targets[e] = t;
  sources[e] = s;
  counts[e] = Number(count);
  neuropils[e] = regionIndex.get(region);
  incomingEdges[incomingCursor[t]++] = e;
}
const positions = new Float32Array(n * 3),
  transmitters = new Uint8Array(n),
  groups = [...new Set(nodes.map((n) => n.group))],
  groupCodes = new Uint8Array(n),
  sides = new Int8Array(n);
let neuronsHeader = true;
for await (const line of rows('neurons.csv.gz')) {
  if (neuronsHeader) {
    neuronsHeader = false;
    continue;
  }
  const v = line.split(','),
    i = index.get(v[0]);
  if (i !== undefined) transmitters[i] = ntCodes[v[2]] || 0;
}
for (let i = 0; i < n; i++) {
  positions.set(nodes[i].position, i * 3);
  groupCodes[i] = groups.indexOf(nodes[i].group);
  sides[i] = nodes[i].side === 'left' ? -1 : nodes[i].side === 'right' ? 1 : 0;
}
for (const [name, array] of Object.entries({
  offsets,
  targets,
  sources,
  counts,
  neuropils,
  incomingOffsets,
  incomingEdges,
  inputSum,
  positions,
  transmitters,
  groupCodes,
  sides
}))
  save(name + '.bin', Buffer.from(array.buffer, array.byteOffset, array.byteLength));
save('nodes.json', JSON.stringify(nodes));
const manifest = {
  format: 1,
  release: 'FAFB v783',
  annotations: 'v2.1.0 / ebd66db2596fcc39c6950fb54ea3efa00f7fe8a0',
  neurons: n,
  edges: edgeCount,
  synapses,
  skippedRows: skipped,
  regions,
  groups,
  units: 'nanometres',
  positionKind: 'annotation anchor (not necessarily soma)',
  connectionTable: 'connections_no_threshold.csv.gz / Codex Buhmann',
  threshold: 1,
  created: '2026-10-26',
  sources: {
    annotations:
      'https://github.com/flyconnectome/flywire_annotations/tree/ebd66db2596fcc39c6950fb54ea3efa00f7fe8a0',
    connections:
      'https://storage.googleapis.com/flywire-data/codex/data/fafb/783/connections_no_threshold.csv.gz'
  },
  hashes: {}
};
for (const name of ['neuron_annotations_v2.1.0.tsv', 'connections_no_threshold.csv.gz']) {
  const hash = createHash('sha256');
  for await (const part of createReadStream(resolve(root, 'raw', name))) hash.update(part);
  manifest.hashes[name] = hash.digest('hex');
}
save('manifest.json', JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ neurons: n, edges: edgeCount, synapses, skipped }));
