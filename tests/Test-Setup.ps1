$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../setup/Setup.ps1') -Check | Out-Null
function Rejects([scriptblock]$Action) {
    $rejected = $false
    try {
        & $Action | Out-Null
    } catch {
        $rejected = $true
    }
    if (-not $rejected) {
        throw 'Expected setup to reject invalid input'
    }
}
Rejects {
    Get-SetupPath '../outside'
}
Rejects {
    Test-DataStage 'unknown'
}
Rejects {
    Get-Artifact ([pscustomobject]@{
        url='http://nodejs.org/file'
        sha256=('0' * 64)
    }) 'node.zip'
}
Rejects {
    Get-Artifact ([pscustomobject]@{
        url='https://evil.example/file'
        sha256=('0' * 64)
    }) 'node.zip'
}
Rejects {
    Get-Artifact ([pscustomobject]@{
        url='https://nodejs.org/file'
        sha256='invalid'
    }) 'node.zip'
}
Rejects {
    Get-Artifact ([pscustomobject]@{
        url='https://nodejs.org/file'
        sha256=('0' * 64)
    }) '../outside'
}
$originalRoot = $setupRoot
$fixture = Get-SetupPath ('tests/setup-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixture | Out-Null
try {
    $setupRoot = $fixture
    $sources.outputs = [pscustomobject]@{
        fixture=[pscustomobject]@{
            'sample.bin'=3
        }
    }
    if (Test-DataStage 'fixture') {
        throw 'Missing output accepted'
    }
    $dataDirectory = Join-Path $fixture 'FlyWire/derived/brain'
    New-Item -ItemType Directory -Path $dataDirectory -Force | Out-Null
    $sample = Join-Path $dataDirectory 'sample.bin'
    [IO.File]::WriteAllBytes($sample, [byte[]]@(1, 2, 3))
    if (-not (Test-DataStage 'fixture')) {
        throw 'Complete output rejected'
    }
    [IO.File]::WriteAllBytes($sample, [byte[]]@(1, 2))
    if (Test-DataStage 'fixture') {
        throw 'Truncated output accepted'
    }
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $zipPath = Join-Path $fixture 'unsafe.zip'
    $zip = [IO.Compression.ZipFile]::Open($zipPath, [IO.Compression.ZipArchiveMode]::Create)
    try {
        [void]$zip.CreateEntry('../escape.txt')
    } finally {
        $zip.Dispose()
    }
    Rejects {
        Expand-Node $zipPath
    }
    if (Test-Path -LiteralPath (Join-Path $fixture 'escape.txt')) {
        throw 'ZIP traversal wrote a file'
    }
} finally {
    $setupRoot = $originalRoot
    $actual = Get-SetupPath $fixture
    if (-not $actual.StartsWith((Join-Path $originalRoot 'tests') + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Unsafe test cleanup'
    }
    Assert-SetupTree $actual
    Remove-Item -LiteralPath $actual -Recurse -Force
}
Write-Output 'PASS: setup preflight; path/host/hash boundaries; missing/truncated stage outputs; ZIP traversal. No network or installers.'
