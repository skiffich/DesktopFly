import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readArray } from './binary.mjs';

export class Connectome {
  constructor(directory) {
    this.manifest = JSON.parse(readFileSync(resolve(directory, 'manifest.json'), 'utf8'));
    this.nodes = JSON.parse(readFileSync(resolve(directory, 'nodes.json'), 'utf8'));
    this.n = this.nodes.length;
    const n = this.n,
      edges = this.manifest.edges;
    if (
      !Array.isArray(this.nodes) ||
      !n ||
      n !== this.manifest.neurons ||
      !Number.isSafeInteger(edges) ||
      edges < 0
    )
      throw Error('Invalid connectome dimensions');
    const buffers = {
      offsets: [Uint32Array, n + 1],
      incomingOffsets: [Uint32Array, n + 1],
      targets: [Uint32Array, edges],
      sources: [Uint32Array, edges],
      counts: [Uint32Array, edges],
      neuropils: [Uint16Array, edges],
      incomingEdges: [Uint32Array, edges],
      inputSum: [Float32Array, n],
      positions: [Float32Array, n * 3],
      transmitters: [Uint8Array, n],
      groupCodes: [Uint8Array, n],
      sides: [Int8Array, n]
    };
    for (const [name, [Type, length]] of Object.entries(buffers)) {
      this[name] = readArray(resolve(directory, name + '.bin'), Type);
      if (this[name].length !== length) throw Error('Invalid buffer length: ' + name);
    }
    if (this.offsets[n] !== edges || this.incomingOffsets[n] !== edges)
      throw Error('Invalid edge offsets');
  }

  search(query = '', group = null) {
    query = query.slice(0, 100).toLowerCase();
    const matches = [];
    for (let index = 0; index < this.n && matches.length < 100; index++) {
      const { id, type, class: cellClass, group: nodeGroup, side } = this.nodes[index];
      if (group && nodeGroup !== group) continue;
      if (
        !query ||
        id.includes(query) ||
        type.toLowerCase().includes(query) ||
        cellClass.toLowerCase().includes(query)
      ) {
        matches.push({ index, id, type, group: nodeGroup, side });
      }
    }
    return matches;
  }

  neuron(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.n) throw Error('Invalid neuron');
    const edge = (e) => ({
      index: e,
      source: this.sources[e],
      target: this.targets[e],
      synapses: this.counts[e],
      neuropil: this.manifest.regions[this.neuropils[e]],
      nt: this.nodes[this.sources[e]].nt
    });
    const outgoing = [],
      incoming = [];
    for (let e = this.offsets[index]; e < this.offsets[index + 1]; e++) {
      outgoing.push(edge(e));
    }
    for (let p = this.incomingOffsets[index]; p < this.incomingOffsets[index + 1]; p++) {
      incoming.push(edge(this.incomingEdges[p]));
    }
    outgoing.sort((a, b) => b.synapses - a.synapses);
    incoming.sort((a, b) => b.synapses - a.synapses);
    return {
      index,
      ...this.nodes[index],
      outgoingCount: outgoing.length,
      incomingCount: incoming.length,
      outgoing: outgoing.slice(0, 1000),
      incoming: incoming.slice(0, 1000),
      edgeListLimit: 1000
    };
  }
}
