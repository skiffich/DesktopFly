param([switch]$Yes)
$ErrorActionPreference = 'Stop'
$taskRoot = $PSScriptRoot
$setupScript = Join-Path $taskRoot 'setup\Setup.ps1'
$status = & $setupScript -Yes:$Yes
& (Join-Path $taskRoot 'DesktopFly\Build.ps1')
& (Join-Path $taskRoot 'FlyWire\gpu\Build.ps1')
& (Join-Path $taskRoot 'setup\Gpu.ps1') -Apply | Out-Null
$nodePath = $status.Node
$serverPath = Join-Path $taskRoot 'FlyWire\runtime\server.mjs'
$serverProcess = $null
try {
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        $manifest = $null
        try {
            $manifest = Invoke-RestMethod 'http://127.0.0.1:4187/api/manifest' -TimeoutSec 1
        } catch { }
        if ($manifest) {
            if ($manifest.neurons -ne 139255 -or $manifest.edges -ne 16847997 -or $manifest.release -ne 'FAFB v783') {
                throw 'Port 4187 is occupied by a different service.'
            }
            break
        }
        if (-not $serverProcess) {
            $serverProcess = Start-Process -FilePath $nodePath -ArgumentList ('"' + $serverPath + '"') -WorkingDirectory $taskRoot -WindowStyle Hidden -PassThru
        } elseif ($serverProcess.HasExited) {
            throw 'Brain server failed to start. Check port 4187 and the named pipe.'
        }
        Start-Sleep -Milliseconds 250
    }
    if (-not $manifest) {
        throw 'Brain server did not become ready'
    }
    $state = Invoke-RestMethod 'http://127.0.0.1:4187/api/state' -TimeoutSec 2
    if ($state.compute.backend -ne 'D3D11' -or $state.compute.error) {
        throw 'The running FlyWire instance is not a healthy GPU engine. Stop it before launching GPU mode.'
    }
    Start-Process 'http://127.0.0.1:4187'
    $flyProcess = Start-Process -FilePath (Join-Path $taskRoot 'DesktopFly\bin\NeuroFly.exe') -WindowStyle Normal -PassThru
    Write-Host 'FlyWire running. Exit fly via Ctrl+Shift+F12 or tray; its brain server then stops.'
    $flyProcess.WaitForExit()
} finally {
    if ($serverProcess -and -not $serverProcess.HasExited) {
        Stop-Process -Id $serverProcess.Id
    }
}
