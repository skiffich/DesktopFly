# FlyWire

Windows 10/11 x64; PowerShell 5.1 x64; .NET 4.8; WebGL2. Recommended: 16 GB RAM, 40 GB free. Setup: ~15 GB download, ~24 GB retained.

## Run

- `Start-FlyWire.cmd`: setup/build/launch.
- `Setup-FlyWire.cmd`: setup only; `-Check`: inspect; `-Yes`: approve downloads.

Setup resumes incomplete stages and verifies checksums. Move corrupt archives aside before retrying. Stop the server before preparation. Restricted PowerShell scripts require separate process-only approval; saved policy is unchanged.

## Dependencies

Sources/versions/hashes: [sources.json](setup/sources.json). Wheels: [requirements.txt](FlyWire/tools/requirements.txt).

| Files | Content |
| --- | --- |
| `.local/` | Node/Python, installers, cache |
| `.venv/` | NumPy/PyArrow |
| `FlyWire/raw/` | External datasets |
| `FlyWire/derived/` | Generated brain |
| `DesktopFly/bin/` | Native build |

All ignored by Git. Existing Node 22+ is reused. Python handles downloads; NumPy/PyArrow handle skeletons/contacts. No npm dependencies or global PATH/Python changes. Python uses its per-user installer. Missing .NET/VC++: follow setup's official installer links.

## Controls

- View: drag rotate; wheel zoom; Shift/right-drag pan; Home reset.
- Neuron: click select; F fit; Esc clear.
- **Test impulse** records an 800 ms model response: voltage traces, direct signed contributions to six neighbors and observed firing. Click a neighbor to open it in 3D. Background activity is not a controlled causal comparison.
- Fly: click swat; Ctrl+Shift+B bin anchor; Ctrl+Shift+F12 exit. Tray: pause/respawn/exit.

Respawn: 10–25 s. Map freeze is display-only. UK/EN selection persists.

The desktop companion is **NeuroFly** (`DesktopFly/bin/NeuroFly.exe`), with a fly tray icon.
Its tab shows two head-relative eyes, ON/OFF changes, curiosity and danger.
Select an eye cell and **Neuron in 3D** to inspect a mapped photoreceptor.
The cursor attracts at a safe distance; nearby movement triggers escape. Only uncovered recycle-bin icons are landing targets; nonempty bins are preferred.
Targets and motivations are decoded from simulated neural responses, with no scripted interest/exploration schedule. **Target signal ↗** opens a contributing readout neuron. The native fly only senses, executes motor commands and animates; the decoder remains a model, not a trained biological policy.

## Development

Test files: `tests/*.mjs`, `tests/Test-*.ps1`, `tests/*.py`. Examples from the project root:

```powershell
$node = (& .\setup\Setup.ps1 -Check).Node
& $node tests/binary.mjs
powershell -File tests/Test-Setup.ps1
.venv\Scripts\python.exe -B tests/download-data.py
```

Full-graph tests require prepared data; Python tests require the pinned environment. `arbor-server.mjs` requires a running server. `desktop-bridge.mjs` injects sensors: stop the native fly.

Windows PowerShell scripts: `DesktopFly/Build.ps1`, `DesktopFly/Preview-Sprites.ps1`. Native `--inspect` / `--inspect-overlay` activate sensors.

[Architecture](ARCHITECTURE.md)
