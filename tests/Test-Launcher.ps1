$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../setup/Setup.ps1') -Check | Out-Null
$fixture = Get-SetupPath ('tests/launcher space-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path (Join-Path $fixture 'setup'), (Join-Path $fixture 'DesktopFly'), (Join-Path $fixture 'FlyWire/gpu') | Out-Null
try {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../Start-FlyWire.ps1') -Destination $fixture
    Set-Content -LiteralPath (Join-Path $fixture 'node.cmd') -Encoding ASCII -Value '@echo v24.22.1'
    Set-Content -LiteralPath (Join-Path $fixture 'DesktopFly/Build.ps1') -Encoding ASCII -Value '# Build stub: never overwrite the native application.'
    Set-Content -LiteralPath (Join-Path $fixture 'FlyWire/gpu/Build.ps1') -Encoding ASCII -Value '# GPU build stub.'
    Set-Content -LiteralPath (Join-Path $fixture 'setup/Gpu.ps1') -Encoding ASCII -Value 'param([switch]$Apply) # GPU preferences stub: no registry writes.'
    Set-Content -LiteralPath (Join-Path $fixture 'setup/Setup.ps1') -Encoding ASCII -Value @'
param([switch]$Check, [switch]$Yes)
$ready = Join-Path $PSScriptRoot '../ready'
Add-Content -LiteralPath (Join-Path $PSScriptRoot '../setup-calls') -Value 'setup' -Encoding ASCII
if (-not $Check -and -not (Test-Path -LiteralPath $ready)) {
    if (-not $Yes) { throw 'Approval was not forwarded' }
    Set-Content -LiteralPath $ready -Value 'prepared' -Encoding ASCII
}
[pscustomobject]@{Node=(Join-Path $PSScriptRoot '../node.cmd');Data=(Test-Path -LiteralPath $ready);Compiler=$true;Sprite=$true}
'@
    $fixtureState = [pscustomobject]@{
        ManifestCalls=0
        ServerStarts=0
        Scenario=''
        Stopped=@()
        Fly=$null
    }
    function Invoke-RestMethod($Uri) {
        if ($Uri -like '*/api/state') {
            return [pscustomobject]@{compute=[pscustomobject]@{backend=$(if($fixtureState.Scenario -eq 'cpu'){'CPU'}else{'D3D11'})}}
        }
        $fixtureState.ManifestCalls++
        if ($fixtureState.Scenario -eq 'new' -and $fixtureState.ManifestCalls -eq 1) {
            throw 'Not started yet'
        }
        [pscustomobject]@{
            neurons=139255
            edges=16847997
            release=$(if ($fixtureState.Scenario -eq 'wrong') {
                'Unknown'
            } else {
                'FAFB v783'
            })
        }
    }
    function Start-Process($FilePath, $ArgumentList, $WorkingDirectory, $WindowStyle, [switch]$PassThru) {
        if ($FilePath -like '*node.cmd') {
            $fixtureState.ServerStarts++
            return [pscustomobject]@{
                Id=4242
                HasExited=$false
            }
        }
        if ($FilePath -like '*NeuroFly.exe') {
            $fixtureState.Fly = [pscustomobject]@{
                Waited=$false
            }
            $fixtureState.Fly | Add-Member ScriptMethod WaitForExit {
                $this.Waited = $true
            }
            return $fixtureState.Fly
        }
    }
    function Stop-Process($Id) {
        $fixtureState.Stopped += $Id
    }
    function Start-Sleep { }
    $expectedCalls = 0
    foreach ($scenario in @('new', 'existing', 'wrong', 'cpu')) {
        $fixtureState.Scenario = $scenario
        $fixtureState.ManifestCalls = $fixtureState.ServerStarts = 0
        $fixtureState.Stopped = @()
        $fixtureState.Fly = $null
        $failed = $false
        $failure = ''
        try {
            & (Join-Path $fixture 'Start-FlyWire.ps1') -Yes
        } catch {
            $failed = $true
            $failure = $_.Exception.Message
        }
        $expectedCalls++
        if (@(Get-Content -LiteralPath (Join-Path $fixture 'setup-calls')).Count -ne $expectedCalls) {
            throw 'Setup must run once per launch'
        }
        if ($scenario -in @('wrong', 'cpu')) {
            if (-not $failed -or $fixtureState.Fly) {
                throw 'Unexpected server was accepted'
            }
        } else {
            if ($failed -or -not $fixtureState.Fly.Waited) {
                throw "Launcher failed: $scenario / $failure"
            }
            if ($scenario -eq 'new' -and ($fixtureState.ServerStarts -ne 1 -or $fixtureState.Stopped -notcontains 4242)) {
                throw 'Owned server lifecycle failed'
            }
            if ($scenario -eq 'existing' -and ($fixtureState.ServerStarts -ne 0 -or $fixtureState.Stopped.Count)) {
                throw 'Reused server must not be stopped'
            }
        }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $fixture 'ready'))) {
        throw 'First-run setup was not called'
    }
} finally {
    $actual = Get-SetupPath $fixture
    if (-not $actual.StartsWith((Join-Path $setupRoot 'tests') + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Unsafe fixture cleanup'
    }
    Assert-SetupTree $actual
    Remove-Item -LiteralPath $actual -Recurse -Force
}
Write-Output 'PASS: first-run setup, space-containing paths, owned/reused server lifecycle and wrong-server rejection. No real sensors or server started.'
