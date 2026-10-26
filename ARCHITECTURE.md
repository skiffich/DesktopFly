# Architecture

Sensors → pipe → brain → descending readout → movement; viewer observes the same simulation.

HTTP: `127.0.0.1:4187`; pipe: `\\.\pipe\FlyWireDesktopBrain-v1`.

## Ownership

- `FlyWire/runtime/`: `connectome.mjs` graph/search; `brain.mjs` simulation/probes; `desktop-program.mjs` sensor/readout adapter; `desktop-behavior.mjs` movement; `server.mjs` transport/registry.
- `FlyVisualizer/`: `brain-client.js` shared stream; `brain-view.js` 3D/inspector; `programs/desktop.js` application UI.
- `DesktopFly/`: native window, sensing, animation.

## Programs/API

`Brain.connect(program | null)` preserves neural state and stops the previous program's output. Tab selection does not switch programs.

Runtime: `id`, `receive(input,now)`, `isConnected(now)`, `encode(brain,now)`, `update(brain,now)`, `snapshot(now)`, `stop(tick)`. Adapters validate inputs, add currents and decode outputs.

UI: `{id,label,mount(panel,context)}` → `{update(state)}`. Context: `send(input)`, `control(name,data)`. Register UI in `app.js`; runtime factories/static allowlist in `server.mjs`.

- `POST /api/program`: `{"id":"desktop"}` or `{"id":null}`.
- `POST /api/input`: active `program` ID and validated `input`.

POST headers: `Content-Type: application/json`, `X-FlyWire-Control: 1`; limit: 1 KiB. Host/Origin and static allowlists apply. Pipe frames are separately bounded.

Server: `--program=none`, `--no-desktop-pipe`.

## Data/model

FAFB v783, annotations v2.1.0: 139,255 neurons; 16,847,997 directed records; 54,492,922 aggregate synapses; 54,492,970 indexed contacts (48-contact discrepancy unresolved). Units: nm; IDs: string/uint64. Anchors need not be somata; axon/dendrite labels are absent.

CPU LIF: dt 10 ms; decay 0.84; threshold 1 + adaptation; adaptation +0.16/spike, decay 0.987; refractory 30 ms.

`weight = sign * 0.45 * synapse_count / sqrt(max(30, incoming_synapses))`

Inhibitory GABA/glutamate signs and sensory/motor mappings are assumptions. Activity/smell are simulated; stale input stops movement.

## Rendering/sensing

WebGL2 VBOs, cached anatomy, R32F timestamps, GPU picking. Waves follow skeleton paths; speed is illustrative. Overview: ≤8 paths/neuron, 3 µm simplification. Detail candidates/concurrency/cache: 16/3/40. Circuit neighbors: 8. Contact caps: 1,024/detail, 8,000/selection. Full published LOD1 loads on selection.

320×180 capture at ~5 Hz → 16×9 luminance/motion and heuristic supports; cursor/window/bin geometry. No OCR, capture storage or external image transmission.

NeuroFly additionally samples two head-relative 8×9 fans (angles × logarithmic distance), with temporal ON/OFF channels.
`retina.mjs` bins annotated photoreceptors by hemisphere and anatomical coordinates; this is an engineered spatial adapter, **not measured ommatidial retinotopy**.
Cursor visibility uses its local position and head direction, separately from captured luminance; a purple dot identifies that synthetic visual input.
Virtual cursor/bin odors drive olfactory inputs; contact drives gustatory inputs. Synthetic reward/aversion currents target annotated PAM/PPL1 cells, and heading drives EPG cells. Subsequent propagation uses the full graph; movement still uses an engineered adapter gated by descending activity. Reward is a model variable, not evidence of pleasure or learned behavior.

Bin eligibility requires its desktop icon rectangle to be inside the work area and uncovered by visible, non-minimized, non-cloaked windows. Own overlay and desktop hosts are excluded. Occlusion uses conservative window rectangles. `SHQueryRecycleBin` supplies only empty/nonempty status; names and file contents are not read. Eligibility is rechecked each capture, fullness about once a second.

Preparation: connectivity → skeletons → overview → contacts. Stop the server; run `Setup-FlyWire.cmd`. Sources/checksums: `setup/sources.json`. [Data terms](https://flywire.ai/guidelines).
