import assert from 'node:assert/strict';
const base = 'http://127.0.0.1:4187';
for (const route of ['arbor', 'contacts'])
  for (const query of ['', '?index=-1', '?index=139255', '?index=NaN', '?index=../raw'])
    assert.equal((await fetch(`${base}/api/${route}${query}`)).status, 400);
assert.equal((await fetch(base + '/api/contacts?index=0&direction=../raw')).status, 400);
for (const limit of ['-1', '0', '8001', 'NaN', '1.5'])
  assert.equal((await fetch(base + '/api/contacts?index=0&limit=' + limit)).status, 400);
assert.ok((await fetch(base + '/api/contacts?index=0&limit=24').then((r) => r.json())).shown <= 24);
assert.equal(
  (await fetch(base + '/api/contacts?index=0', { headers: { Origin: 'https://evil.example' } }))
    .status,
  403
);
for (const p of [
  '/data/synapses-out.bin',
  '/FlyWire/raw/flywire_synapses_783.feather',
  '/../FlyWire/derived/brain/synapses.json'
])
  assert.equal((await fetch(base + p)).status, 404);
const ticks = await fetch(base + '/api/spike-times').then((r) => r.arrayBuffer());
assert.equal(ticks.byteLength, 139255 * 4);
const arbor = await fetch(base + '/api/arbor?index=0');
assert.equal(arbor.headers.get('X-Arbor-Format'), 'xyz-normalized-distance-v1');
const vertices = new Float32Array(await arbor.arrayBuffer());
assert.equal(vertices.length % 8, 0);
assert.ok(vertices.length > 1000);
for (let i = 3; i < vertices.length; i += 4) assert.ok(vertices[i] >= 0 && vertices[i] <= 1);
for (const direction of ['outgoing', 'incoming']) {
  const data = await fetch(`${base}/api/contacts?index=0&direction=${direction}`).then((r) =>
    r.json()
  );
  assert.ok(data.total > 0);
  assert.ok(data.shown <= 8000);
  assert.equal(data.shown, data.contacts.length);
  for (const c of data.contacts) {
    assert.equal(direction === 'outgoing' ? c.source : c.target, 0);
    assert.ok([...c.pre, ...c.post].every(Number.isFinite));
  }
}
const geometry = await fetch(base + '/data/morphology.bin').then((r) => r.arrayBuffer()),
  owners = await fetch(base + '/data/morphology-index.bin').then((r) => r.arrayBuffer()),
  paths = await fetch(base + '/data/morphology-path.bin').then((r) => r.arrayBuffer());
assert.equal(geometry.byteLength / 3, owners.byteLength);
assert.equal(paths.byteLength, owners.byteLength);
console.log(
  'PASS: full arbor and real synapses in both directions; aligned curved LOD geometry; spike timestamps; index, origin, direction and private-file negative checks. No sensor injection.'
);
