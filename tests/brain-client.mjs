import assert from 'node:assert/strict';
import { json, binary, connectBrain } from '../FlyVisualizer/brain-client.js';

{
  const originalFetch = globalThis.fetch;
  try {
    const options = { method: 'POST', headers: { 'X-FlyWire-Control': '1' }, body: '{}' };
    globalThis.fetch = async (url, received) => {
      assert.equal(url, '/api/test');
      assert.equal(received, options);
      return { ok: true, json: async () => ({ ok: true }) };
    };
    assert.deepEqual(await json('/api/test', options), { ok: true });

    const bytes = new Uint8Array([1, 2, 3]).buffer;
    globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => bytes });
    assert.equal(await binary('/data/test.bin'), bytes);

    globalThis.fetch = async () => ({ ok: false, status: 403 });
    await assert.rejects(json('/api/test'), /HTTP 403/);
    await assert.rejects(binary('/data/test.bin'), /HTTP 403/);
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => {
        throw new SyntaxError('Invalid JSON');
      }
    });
    await assert.rejects(json('/api/test'), SyntaxError);
    globalThis.fetch = async () => {
      throw new Error('Disconnected');
    };
    await assert.rejects(json('/api/test'), /Disconnected/);
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log(
    'PASS: request options; binary response; HTTP, JSON and connection failures. No network requests sent.'
  );
}

{
  const originalFetch = globalThis.fetch,
    originalTimeout = globalThis.setTimeout;
  let scheduled,
    requests = 0,
    failed = false,
    updates = 0,
    errors = 0;
  globalThis.setTimeout = (callback) => {
    scheduled = callback;
    return 0;
  };
  globalThis.fetch = async (url) => {
    requests++;
    return {
      ok: !failed,
      status: 503,
      json: async () => ({ tick: 7 }),
      arrayBuffer: async () => new Int32Array([7]).buffer
    };
  };
  const connection = connectBrain();
  try {
    connection.subscribe(() => {
      throw Error('Broken application');
    });
    connection.subscribe(
      (state, spikes) => {
        assert.equal(state.tick, 7);
        assert.equal(new Int32Array(spikes)[0], 7);
        updates++;
      },
      () => errors++
    );
    await new Promise(setImmediate);
    assert.equal(requests, 2, 'Subscribers must share one state/spike request pair');
    assert.equal(updates, 1, 'A broken application must not stop other subscribers');
    const unsubscribe = connection.subscribe(() => updates++);
    await new Promise(setImmediate);
    assert.equal(updates, 2, 'Late subscribers must receive the current state');
    unsubscribe();
    failed = true;
    await scheduled();
    assert.equal(errors, 1, 'Transport failures must reach subscribers');
    failed = false;
    await scheduled();
    assert.equal(updates, 3, 'The stream must recover without recreating applications');
    let release;
    connection.subscribe(() => new Promise((resolve) => (release = resolve)));
    await new Promise(setImmediate);
    await scheduled();
    await new Promise(setImmediate);
    assert.equal(updates, 4, 'A stalled subscriber must not delay healthy applications');
    release();
    connection.close();
    await scheduled();
    assert.equal(updates, 4, 'Closing must stop delivery');
  } finally {
    connection.close();
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = originalTimeout;
  }
  console.log(
    'PASS: shared stream, application isolation, late subscription, unsubscribe, transport recovery and close.'
  );
}
