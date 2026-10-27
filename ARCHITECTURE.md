# Architecture

Sensors → pipe → brain → descending readout → movement; viewer observes the same simulation.

HTTP: `127.0.0.1:4187`; pipe: `\\.\pipe\FlyWireDesktopBrain-v1`.

## Ownership

- `FlyWire/runtime/`: `connectome.mjs` graph/search; `brain.mjs` CPU reference/probes; `gpu-brain.mjs` GPU transport/readback; `desktop-senses.mjs` measurements; `desktop-program.mjs` sensory encoding/neural readout; `desktop-behavior.mjs` mechanical actuator; `server.mjs` transport/registry.
- `FlyWire/gpu/`: native D3D11 compute host, HLSL LIF kernel and local MSVC build script.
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

LIF: dt 10 ms; decay 0.84; threshold 1 + adaptation; adaptation +0.16/spike, decay 0.987; refractory 30 ms.

`weight = sign * 0.45 * synapse_count / sqrt(max(30, incoming_synapses))`

Inhibitory GABA/glutamate signs and sensory/motor mappings are assumptions. Activity/smell are simulated; stale input stops movement.

## GPU execution

Default execution uses a persistent native helper with `IDXGIFactory6::EnumAdapterByGpuPreference(HIGH_PERFORMANCE)` and an explicit hardware D3D11 device. Software adapters are rejected. Each shader thread updates one neuron, pulling previous-step spikes through its incoming synapses. CSR connectivity and weights remain in VRAM; states use double buffers. The shader computes synaptic currents, potentials, adaptation, refractory periods, firing traces and timestamps. Group-flow diagnostics use unsigned fixed-point accumulation at 1/1024 precision; they do not feed neural dynamics.

Node sends validated sensory currents and sparse-stimulus buffers, then reads completed state back for the existing adapter, probes and viewer. Sensory encoding, goal/motor readout, recording and transport remain CPU work; the full neural propagation and LIF integration run on GPU. There is one in-flight step. Controls wait for completion; observers see the last completed state. Device failure pauses the brain and stops output instead of silently switching to CPU.

The bounded local binary pipe validates dimensions, CSR offsets, neuron/group indices, finite weights/inputs, tick ordering and frame sizes. Helper/shader paths must resolve inside the workspace. No network service, driver installation or new runtime package is required. GPU arithmetic is float32; tests compare controlled spike timing/state against the CPU reference within 1e-5, verify real hardware selection, and run the complete published graph. `--cpu` is an explicit reference mode.

## Rendering/sensing

WebGL2 VBOs, cached anatomy, R32F timestamps, GPU picking. Waves follow skeleton paths; speed is illustrative. Overview: ≤8 paths/neuron, 3 µm simplification. Detail candidates/concurrency/cache: 16/3/40. Circuit neighbors: 8. Contact caps: 1,024/detail, 8,000/selection. Full published LOD1 loads on selection.

320×180 capture at ~5 Hz → 16×9 luminance/motion and heuristic supports; cursor/window/bin geometry. No OCR, capture storage or external image transmission.

NeuroFly additionally samples two head-relative 8×9 fans (angles × logarithmic distance), with temporal ON/OFF channels.
`retina.mjs` bins annotated photoreceptors by hemisphere and anatomical coordinates; this is an engineered spatial adapter, **not measured ommatidial retinotopy**.
Cursor visibility uses its local position and head direction, separately from captured luminance; a purple dot identifies that synthetic visual input.
Virtual cursor/bin odors drive olfactory inputs; physical contact drives gustatory inputs. Synthetic appetitive/alarm currents target annotated PAM/PPL1 and mechanosensory cells; heading drives EPG cells. Subsequent propagation uses the full graph. Reward is a model variable, not evidence of pleasure or learned behavior.

## Neural decisions and the body

Object readout pools contain the actual postsynaptic targets of each retinal population, found from published directed edges. Candidate response is mean firing trace plus absolute membrane potential, including inhibitory responses. Switching a visible target requires a 40% stronger response sustained for 700 ms. Overlapping detections retain the landing point; vanished supports are discarded immediately. Cursor pursuit is modulated by PAM activity; avoidance reads mechanosensory/PPL1 activity; surface inspection reads olfactory/gustatory activity. Without an object response, bilateral descending activity supplies a flight vector. All movement requires nonzero descending activity.

No visit counters, hand-scored novelty/distance/bin preferences, periodic cursor-interest schedule, or timed sniff/crawl/explore cycle remain. Native `DesktopFly` measures local pixels, geometry and visibility, then executes commands and draws animation. Contact is derived from those measurements. Occlusion and surface eligibility are physical constraints, not preference scores. The actuator handles alignment, support, leg placement, collision bounds and short transition dwells only. Neural dynamics determine target changes and inspection; they do not guarantee varied behavior or learned preferences.

This remains an **engineered readout of the simulated connectome**, not a recovered or trained biological policy. Sensory mappings, population meanings, thresholds and motor decoding are assumptions. No artificial decision neurons or invented synapses are added. `action.goal.neuron` identifies a contributing readout neuron; the viewer's target-signal button opens that neuron. Causal regression tests hold sensors fixed and change neural responses, and silence neural outputs to verify movement stops.

Bin eligibility requires its desktop icon rectangle to be inside the work area and uncovered by visible, non-minimized, non-cloaked windows. Own overlay and desktop hosts are excluded. Occlusion uses conservative window rectangles. `SHQueryRecycleBin` supplies only empty/nonempty status; names and file contents are not read. Eligibility is rechecked each capture, fullness about once a second.

Preparation: connectivity → skeletons → overview → contacts. Stop the server; run `Setup-FlyWire.cmd`. Sources/checksums: `setup/sources.json`. [Data terms](https://flywire.ai/guidelines).
