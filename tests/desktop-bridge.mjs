import assert from 'node:assert/strict';
import net from 'node:net';
const base = 'http://127.0.0.1:4187';
const sensors = {
  x: 500,
  y: 400,
  cursorX: 200,
  cursorY: 200,
  heading: 0,
  bounds: { left: 0, top: 0, right: 1920, bottom: 1080 },
  retina: Array(144).fill(0.5),
  places: [{ x: 1200, y: 600, kind: 'shelter' }]
};
const socket = net.connect('\\\\.\\pipe\\FlyWireDesktopBrain-v1');
await new Promise((resolve, reject) => {
  socket.once('connect', resolve);
  socket.once('error', reject);
});
socket.setEncoding('utf8');
let response = '';
const gotResponse = new Promise((resolve, reject) => {
  socket.once('error', reject);
  socket.on('data', (chunk) => {
    response += chunk;
    if (response.includes('\n')) resolve();
  });
});
socket.write(JSON.stringify(sensors) + '\n');
await gotResponse;
const action = JSON.parse(response.trim());
assert.ok(Number.isFinite(action.vx));
const state = await fetch(base + '/api/state').then((r) => r.json());
assert.equal(state.desktop.connected, true);
socket.destroy();
const bad = net.connect('\\\\.\\pipe\\FlyWireDesktopBrain-v1');
await new Promise((resolve, reject) => {
  bad.once('connect', resolve);
  bad.once('error', reject);
});
const closed = new Promise((resolve) => {
  bad.once('close', resolve);
  bad.on('error', () => {});
});
bad.write('{"retina":"not valid"}\n');
await closed;
console.log(
  'PASS: named pipe round-trip and malformed sensor rejection. Synthetic sensor data only.'
);
