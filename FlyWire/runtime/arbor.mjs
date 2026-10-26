// Geometry helper shared by data preparation, the local server and tests.
// Distance follows the undirected skeleton tree from the nearest anchor node.
export function arborPath(records, anchor) {
  if (!(records instanceof Uint8Array) || records.byteLength % 16 || !records.byteLength)
    throw Error('Invalid skeleton records');
  if (!Array.isArray(anchor) || anchor.length !== 3 || !anchor.every(Number.isFinite))
    throw Error('Invalid anchor');
  const data = new DataView(records.buffer, records.byteOffset, records.byteLength),
    n = records.byteLength / 16;
  const xyz = new Float32Array(n * 3),
    parents = new Int32Array(n),
    degree = new Uint32Array(n),
    length = new Float32Array(n);
  let origin = 0,
    nearest = Infinity,
    edgeCount = 0;
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) {
      const v = data.getFloat32(i * 16 + a * 4, true);
      if (!Number.isFinite(v)) throw Error('Invalid skeleton position');
      xyz[i * 3 + a] = v;
    }
    const p = data.getInt32(i * 16 + 12, true);
    if (p >= n || p === i || p < -1) throw Error('Invalid skeleton parent');
    parents[i] = p;
    if (p >= 0) {
      degree[i]++;
      degree[p]++;
      edgeCount++;
    }
    const d = Math.hypot(
      xyz[i * 3] - anchor[0],
      xyz[i * 3 + 1] - anchor[1],
      xyz[i * 3 + 2] - anchor[2]
    );
    if (d < nearest) {
      nearest = d;
      origin = i;
    }
  }
  const offsets = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) offsets[i + 1] = offsets[i] + degree[i];
  const neighbors = new Uint32Array(edgeCount * 2),
    cursor = offsets.slice();
  for (let i = 0; i < n; i++) {
    const p = parents[i];
    if (p < 0) continue;
    if (parents[p] === i) throw Error('Cyclic skeleton');
    neighbors[cursor[i]++] = p;
    neighbors[cursor[p]++] = i;
    length[i] = Math.hypot(
      xyz[i * 3] - xyz[p * 3],
      xyz[i * 3 + 1] - xyz[p * 3 + 1],
      xyz[i * 3 + 2] - xyz[p * 3 + 2]
    );
  }
  const distances = new Float32Array(n).fill(-1),
    previous = new Int32Array(n).fill(-1),
    queue = new Uint32Array(n);
  let maximum = 0,
    components = 0;
  function visit(seed) {
    components++;
    let head = 0,
      tail = 0;
    queue[tail++] = seed;
    distances[seed] = 0;
    while (head < tail) {
      const u = queue[head++];
      for (let j = offsets[u]; j < offsets[u + 1]; j++) {
        const v = neighbors[j];
        if (v === previous[u]) continue;
        if (distances[v] >= 0) throw Error('Cyclic skeleton');
        previous[v] = u;
        distances[v] = distances[u] + (parents[u] === v ? length[u] : length[v]);
        maximum = Math.max(maximum, distances[v]);
        queue[tail++] = v;
      }
    }
  }
  visit(origin);
  for (let i = 0; i < n; i++) if (distances[i] < 0) visit(i);
  if (maximum > 0) for (let i = 0; i < n; i++) distances[i] /= maximum;
  return { xyz, parents, previous, distances, origin, maxDistanceNm: maximum, components };
}

export function arborLines(path) {
  const { xyz, parents, distances } = path;
  let edges = 0;
  for (const p of parents) if (p >= 0) edges++;
  const data = new Float32Array(edges * 8);
  let k = 0;
  for (let i = 0; i < parents.length; i++) {
    const p = parents[i];
    if (p < 0) continue;
    for (const v of [i, p]) {
      data[k++] = xyz[v * 3];
      data[k++] = xyz[v * 3 + 1];
      data[k++] = xyz[v * 3 + 2];
      data[k++] = distances[v];
    }
  }
  return data;
}
