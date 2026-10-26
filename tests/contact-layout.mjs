import assert from 'node:assert/strict';
import { arborIndex } from '../FlyVisualizer/contact-layout.js';
import { decodeContacts } from '../FlyWire/runtime/synapse-contacts.mjs';
const lookup = arborIndex(
  Float32Array.from([0, 0, 0, 0, 10, 0, 0, 0.5, 10, 0, 0, 0.5, 10, 10, 0, 1])
);
assert.equal(lookup([9, 1, 0]), 0.5);
assert.equal(lookup([10, 9, 0]), 1);
assert.throws(() => lookup([NaN, 0, 0]));
assert.throws(() => arborIndex(new Float32Array(3)));
const bytes = Buffer.alloc(32);
bytes.writeUInt32LE(1, 0);
bytes.writeUInt32LE(2, 4);
for (let i = 0; i < 6; i++) bytes.writeFloatLE(100 + i, i * 4 + 8);
const decoded = decodeContacts(bytes, 1, 'outgoing', 3);
assert.equal(decoded.total, 1);
assert.deepEqual(decoded.contacts[0].pre, [100, 101, 102]);
assert.deepEqual(decoded.contacts[0].post, [103, 104, 105]);
assert.equal(decodeContacts(bytes, 2, 'incoming', 3).contacts[0].source, 1);
assert.throws(() => decodeContacts(bytes, 0, 'outgoing', 3));
assert.throws(() => decodeContacts(Buffer.alloc(31), 1, 'outgoing', 3));
assert.throws(() => decodeContacts(bytes, 1, 'outgoing', 2));
assert.throws(() => decodeContacts(bytes, 1, 'outgoing', 3, 9000));
bytes.writeFloatLE(NaN, 8);
assert.throws(() => decodeContacts(bytes, 1, 'outgoing', 3));
console.log(
  'PASS: contact projection along arbors; exact contact decoding; malformed coordinates, bounds and corrupt contact index rejection.'
);
