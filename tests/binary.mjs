import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readArray, readBytes } from '../FlyWire/runtime/binary.mjs';
import { Connectome } from '../FlyWire/runtime/connectome.mjs';

const directory = mkdtempSync(join(dirname(fileURLToPath(import.meta.url)), 'binary-'));
const files = new Set();
const write = (name, bytes) => {
  files.add(name);
  writeFileSync(join(directory, name), bytes);
};
const saveArray = (name, array) =>
  write(name + '.bin', Buffer.from(array.buffer, array.byteOffset, array.byteLength));
try {
  const expected = Buffer.from(Array.from({ length: 33 }, (_, i) => i)),
    source = join(directory, 'bytes.bin');
  write('bytes.bin', expected);
  const bytes = readArray(source, Uint8Array);
  assert.deepEqual(Buffer.from(bytes), expected);
  assert.equal(
    bytes.buffer.byteLength,
    bytes.byteLength,
    'Pooled buffers must not expose unrelated bytes'
  );
  assert.throws(() => readArray(source, Uint16Array), /Misaligned/);
  assert.deepEqual(await readBytes(source, 2, 16), expected.subarray(2, 18));
  assert.equal((await readBytes(source, 0, 0)).length, 0);
  await assert.rejects(readBytes(source, 32, 2), /Truncated/);
  for (const [start, length] of [
    [-1, 1],
    [0, -1],
    [NaN, 1],
    [0, Infinity],
    [0.5, 1],
    [Number.MAX_SAFE_INTEGER, 1]
  ]) {
    await assert.rejects(readBytes(source, start, length), /Invalid binary range/);
  }
  saveArray('large', new Float32Array(4096).fill(0.25));
  assert.deepEqual(
    Buffer.from(readArray(join(directory, 'large.bin'), Float32Array).buffer),
    readFileSync(join(directory, 'large.bin'))
  );

  const manifest = { neurons: 2, edges: 1, regions: ['A'], groups: ['sensory', 'descending'] };
  const nodes = [
    { id: '10', type: 'Alpha', class: 'visual', group: 'sensory', side: 'left', nt: 'ach' },
    { id: '20', type: 'Beta', class: 'motor', group: 'descending', side: 'right', nt: 'gaba' }
  ];
  write('manifest.json', JSON.stringify(manifest));
  write('nodes.json', JSON.stringify(nodes));
  const buffers = {
    offsets: new Uint32Array([0, 1, 1]),
    incomingOffsets: new Uint32Array([0, 0, 1]),
    sources: new Uint32Array([0]),
    targets: new Uint32Array([1]),
    counts: new Uint32Array([3]),
    incomingEdges: new Uint32Array([0]),
    neuropils: new Uint16Array([0]),
    positions: new Float32Array([0, 0, 0, 1, 1, 1]),
    inputSum: new Float32Array([0, 3]),
    transmitters: new Uint8Array([1, 2]),
    groupCodes: new Uint8Array([0, 1]),
    sides: new Int8Array([-1, 1])
  };
  for (const [name, array] of Object.entries(buffers)) saveArray(name, array);
  const graph = new Connectome(directory);
  assert.equal(graph.neuron(0).outgoing[0].target, 1);
  assert.equal(graph.neuron(1).incomingCount, 1);
  assert.equal(graph.search().length, 2);
  assert.equal(graph.search('ALPHA')[0].id, '10');
  assert.equal(graph.search('motor')[0].id, '20');
  assert.equal(graph.search('20')[0].index, 1);
  assert.equal(graph.search('', 'sensory').length, 1);
  assert.deepEqual(graph.search('Alpha', 'descending'), []);
  const many = { n: 150, nodes: Array(150).fill(nodes[0]) };
  assert.equal(Connectome.prototype.search.call(many).length, 100);

  for (const [name, array] of Object.entries(buffers)) {
    saveArray(name, array.subarray(0, array.length - 1));
    assert.throws(
      () => new Connectome(directory),
      /Invalid/,
      name + ' truncation must be rejected'
    );
    saveArray(name, array);
  }
  for (const name of ['offsets', 'incomingOffsets']) {
    saveArray(name, new Uint32Array(3));
    assert.throws(() => new Connectome(directory), /offsets/);
    saveArray(name, buffers[name]);
  }
  for (const edges of [-1, 1.5, '1', null]) {
    write('manifest.json', JSON.stringify({ ...manifest, edges }));
    assert.throws(() => new Connectome(directory), /dimensions/);
  }
  write('manifest.json', JSON.stringify(manifest));
  write('nodes.json', JSON.stringify({ length: 2 }));
  assert.throws(() => new Connectome(directory), /dimensions/);
} finally {
  for (const name of files) unlinkSync(join(directory, name));
  rmdirSync(directory);
}
console.log(
  'PASS: isolated binary I/O; all graph buffer lengths; edge offsets; graph search and result cap. No dataset or network required.'
);
