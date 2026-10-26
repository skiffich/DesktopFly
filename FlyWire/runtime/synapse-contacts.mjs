import { realpathSync, existsSync, statSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import { readArray, readBytes } from './binary.mjs';
const RECORD_BYTES = 32;

export function decodeContacts(buffer, index, direction, total, limit = 8000) {
  if (
    buffer.length % RECORD_BYTES ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= total ||
    !['outgoing', 'incoming'].includes(direction) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 8000
  ) {
    throw Error('Invalid contact records');
  }
  const count = buffer.length / RECORD_BYTES,
    stride = Math.max(1, Math.ceil(count / limit)),
    contacts = [];
  for (let record = 0; record < count; record += stride) {
    const at = record * RECORD_BYTES,
      pre = buffer.readUInt32LE(at),
      post = buffer.readUInt32LE(at + 4);
    if (pre >= total || post >= total || (direction === 'outgoing' ? pre : post) !== index) {
      throw Error('Corrupt contact index');
    }
    const prePosition = [0, 1, 2].map((axis) => buffer.readFloatLE(at + 8 + axis * 4));
    const postPosition = [0, 1, 2].map((axis) => buffer.readFloatLE(at + 20 + axis * 4));
    if (![...prePosition, ...postPosition].every(Number.isFinite))
      throw Error('Corrupt contact position');
    contacts.push({ source: pre, target: post, pre: prePosition, post: postPosition });
  }
  return { index, direction, total: count, shown: contacts.length, contacts, units: 'nanometres' };
}

export class SynapseContacts {
  constructor(directory, neurons) {
    this.directory = realpathSync(directory);
    this.neurons = neurons;
    this.offsets = new Map();
  }

  file(name) {
    const path = realpathSync(resolve(this.directory, name)),
      rel = relative(this.directory, path);
    if (rel.startsWith('..') || isAbsolute(rel)) throw Error('Unsafe synapse file');
    return path;
  }

  get available() {
    return existsSync(resolve(this.directory, 'synapses.json'));
  }

  async neuron(index, direction = 'outgoing', limit = 8000) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.neurons ||
      !['outgoing', 'incoming'].includes(direction) ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 8000
    ) {
      throw Error('Invalid synapse request');
    }
    const label = direction === 'outgoing' ? 'out' : 'in';
    let offsets = this.offsets.get(label);
    if (!offsets) {
      offsets = readArray(this.file(`synapse-${label}-offsets.bin`), Uint32Array);
      if (offsets.length !== this.neurons + 1) throw Error('Invalid contact offsets');
      for (let i = 1; i < offsets.length; i++) {
        if (offsets[i] < offsets[i - 1]) throw Error('Invalid contact order');
      }
      this.offsets.set(label, offsets);
    }
    const start = offsets[index],
      count = offsets[index + 1] - start;
    const path = this.file(`synapses-${label}.bin`);
    if (count > 2000000 || statSync(path).size !== offsets[this.neurons] * RECORD_BYTES) {
      throw Error('Invalid contact file size');
    }
    const bytes = await readBytes(path, start * RECORD_BYTES, count * RECORD_BYTES);
    return decodeContacts(bytes, index, direction, this.neurons, limit);
  }
}
