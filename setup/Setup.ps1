[CmdletBinding()]
param([switch]$Check, [switch]$Yes)
$ErrorActionPreference = 'Stop'
$setupRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))

function Get-SetupPath([string]$Name) {
    $path = [IO.Path]::GetFullPath([IO.Path]::Combine($setupRoot, $Name))
    if ($path -ne $setupRoot -and -not $path.StartsWith($setupRoot + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Path outside project'
    }
    for ($parent = $path; $parent; $parent = [IO.Path]::GetDirectoryName($parent)) {
        if ((Test-Path -LiteralPath $parent) -and ((Get-Item -LiteralPath $parent).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Reparse point refused: $parent"
        }
    }
    return $path
}
$sources = Get-Content -LiteralPath (Get-SetupPath 'setup/sources.json') -Encoding UTF8 -Raw | ConvertFrom-Json

function Test-DataStage([string]$Name) {
    if ($Name -notin $sources.outputs.PSObject.Properties.Name) {
        throw 'Unknown data stage'
    }
    foreach ($file in $sources.outputs.$Name.PSObject.Properties) {
        $path = Get-SetupPath ('FlyWire/derived/brain/' + $file.Name)
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
            return $false
        }
        $size = (Get-Item -LiteralPath $path).Length
        if ($size -eq 0 -or ($file.Value -gt 0 -and $size -ne $file.Value)) {
            return $false
        }
    }
    try {
        if ($Name -eq 'core') {
            return (Get-Content -LiteralPath (Get-SetupPath 'FlyWire/derived/brain/manifest.json') -Raw | ConvertFrom-Json).neurons -eq 139255
        }
        if ($Name -eq 'skeletons') {
            return (Get-Content -LiteralPath (Get-SetupPath 'FlyWire/derived/brain/morphology.json') -Raw | ConvertFrom-Json).skeletonNodes * 16 -eq $sources.outputs.skeletons.'skeleton-records.bin'
        }
        if ($Name -eq 'overview') {
            return (Get-Content -LiteralPath (Get-SetupPath 'FlyWire/derived/brain/morphology.json') -Raw | ConvertFrom-Json).overviewSegments -eq 2967101
        }
        if ($Name -eq 'contacts') {
            return (Get-Content -LiteralPath (Get-SetupPath 'FlyWire/derived/brain/synapses.json') -Raw | ConvertFrom-Json).contacts -eq 54492970
        }
        return $true
    } catch {
        return $false
    }
}

function Get-Artifact($Artifact, [string]$Name) {
    if ([IO.Path]::GetFileName($Name) -ne $Name -or $Name -in @('.', '..')) {
        throw 'Invalid artifact filename'
    }
    $url = [Uri]$Artifact.url
    if ($url.Scheme -ne 'https' -or $url.Host -notin @('nodejs.org', 'www.python.org') -or $url.UserInfo -or -not $url.IsDefaultPort -or $Artifact.sha256 -notmatch '^[a-f0-9]{64}$') {
        throw 'Invalid runtime source'
    }
    $path = Get-SetupPath ('.local/cache/' + $Name)
    if ((Test-Path -LiteralPath $path) -and (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -eq $Artifact.sha256) {
        return $path
    }
    New-Item -ItemType Directory -Path (Split-Path $path) -Force | Out-Null
    $partial = Get-SetupPath ($path + '.download')
    Write-Host "Downloading $($Artifact.url)"
    Invoke-WebRequest -UseBasicParsing -Uri $Artifact.url -OutFile $partial
    if ((Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash -ne $Artifact.sha256) {
        throw "Checksum mismatch: $Name"
    }
    Move-Item -LiteralPath $partial -Destination $path -Force
    return $path
}

function Expand-Node([string]$Archive) {
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $destination = Get-SetupPath '.local'
    $zip = [IO.Compression.ZipFile]::OpenRead($Archive)
    try {
        foreach ($entry in $zip.Entries) {
            $target = Get-SetupPath ([IO.Path]::Combine($destination, $entry.FullName))
            if (-not $target.StartsWith($destination + '\', [StringComparison]::OrdinalIgnoreCase) -or (($entry.ExternalAttributes -shr 16) -band 0xf000) -eq 0xa000) {
                throw 'Unsafe runtime archive entry'
            }
        }
    } finally {
        $zip.Dispose()
    }
    Expand-Archive -LiteralPath $Archive -DestinationPath $destination -Force
}

function Invoke-SetupCommand([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments | Out-Host
    if ($LASTEXITCODE -ne 0) {
        throw "Failed: $Command $($Arguments -join ' ')"
    }
}

function Assert-SetupTree([string]$Directory) {
    $queue = New-Object 'System.Collections.Generic.Queue[string]'
    if (Test-Path -LiteralPath $Directory) {
        $queue.Enqueue((Get-SetupPath $Directory))
    }
    while ($queue.Count) {
        foreach ($item in Get-ChildItem -LiteralPath $queue.Dequeue() -Force) {
            [void](Get-SetupPath $item.FullName)
            if ($item.PSIsContainer) {
                $queue.Enqueue($item.FullName)
            }
        }
    }
}

$node = Get-SetupPath ('.local/' + $sources.node.directory + '/node.exe')
if (-not (Test-Path -LiteralPath $node)) {
    $existingNode = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($existingNode) {
        $node = $existingNode.Source
    }
}
$compiler = Join-Path ([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()) 'csc.exe'
$stages = @('core', 'skeletons', 'overview', 'contacts')
$missing = @($stages | Where-Object {
    -not (Test-DataStage $_)
})
$sprite = Get-SetupPath $sources.sprite
$status = [pscustomobject]@{
    Node = if (Test-Path -LiteralPath $node) {
        $node
    } else {
        $null
    }
    Compiler = Test-Path -LiteralPath $compiler
    Data = $missing.Count -eq 0
    MissingStages = $missing
    Sprite = Test-Path -LiteralPath $sprite
}
if ($Check) {
    return $status
}
if (-not [Environment]::Is64BitOperatingSystem -or [IntPtr]::Size -ne 8) {
    throw 'Use 64-bit Windows PowerShell on Windows 10/11 x64.'
}
if (-not $status.Compiler) {
    throw 'Windows .NET Framework compiler missing. Enable/install .NET Framework 4.8: https://dotnet.microsoft.com/download/dotnet-framework/net48'
}
if (-not $status.Sprite) {
    throw "Project sprite missing: $sprite. Restore the project asset before setup."
}
if ($status.Node) {
    $nodeVersion = & $node --version
    if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 22) {
        $status.Node = $null
    }
}
if (-not $status.Node -or -not $status.Data) {
    Write-Host 'Setup: install missing tools and prepare incomplete data stages. Sources: setup/sources.json.'
    if ($missing.Count) {
        Write-Host "Missing stages: $($missing -join ', '). Full first setup: about 15 GB download, 40 GB free disk recommended."
    }
    if (-not $Yes -and (Read-Host 'Download/install these dependencies and prepare data? [y/N]') -notmatch '^(y|yes)$') {
        throw 'Setup cancelled; no downloads started.'
    }
}
if (-not $status.Node) {
    $node = Get-SetupPath ('.local/' + $sources.node.directory + '/node.exe')
    Expand-Node (Get-Artifact $sources.node 'node.zip')
}
if ($missing.Count) {
    if (Get-NetTCPConnection -LocalPort 4187 -State Listen -ErrorAction SilentlyContinue) {
        throw 'Stop the running brain server before preparing its data.'
    }
    $drive = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($setupRoot))
    $missingBytes = 0L
    $inputNames = @($missing | ForEach-Object {
        $sources.inputs.$_
    } | Select-Object -Unique)
    foreach ($entry in $sources.datasets | Where-Object {
        $_.name -in $inputNames
    }) {
        $target = Get-SetupPath ('FlyWire/raw/' + $entry.name)
        if (-not (Test-Path -LiteralPath $target)) {
            $missingBytes += $entry.bytes
        }
    }
    $requiredBytes = $missingBytes + 1GB
    foreach ($stage in $missing) {
        foreach ($output in $sources.outputs.$stage.PSObject.Properties) {
            $requiredBytes += $output.Value
        }
    }
    if ($missing -contains 'contacts') {
        $requiredBytes += $sources.outputs.contacts.'synapses-out.bin'
    }
    if ($drive.AvailableFreeSpace -lt $requiredBytes) {
        throw 'Insufficient disk space for downloads, output and temporary contact indices.'
    }
    $needsPackages = $missing -contains 'skeletons' -or $missing -contains 'contacts'
    if ($inputNames.Count -or $needsPackages) {
        $python = Get-SetupPath '.local/python/python.exe'
        if (-not (Test-Path -LiteralPath $python)) {
            $installer = Get-Artifact $sources.python 'python-installer.exe'
            $pythonDirectory = Get-SetupPath '.local/python'
            Assert-SetupTree $pythonDirectory
            $installation = Start-Process -FilePath $installer -ArgumentList "/quiet InstallAllUsers=0 TargetDir=`"$pythonDirectory`" PrependPath=0 AssociateFiles=0 Shortcuts=0 Include_launcher=0 InstallLauncherAllUsers=0 Include_test=0 Include_doc=0 Include_tcltk=0 Include_pip=1" -Wait -PassThru -WindowStyle Hidden
            if ($installation.ExitCode -ne 0) {
                throw "Python installer exited with $($installation.ExitCode). Restart Windows if code is 3010, then rerun setup."
            }
        }
    }
    if ($needsPackages) {
        $venv = Get-SetupPath '.venv/Scripts/python.exe'
        Assert-SetupTree (Get-SetupPath '.venv')
        if (-not (Test-Path -LiteralPath $venv)) {
            Invoke-SetupCommand $python @('-I', '-m', 'venv', (Get-SetupPath '.venv'))
        }
        $requirements = Get-SetupPath 'FlyWire/tools/requirements.txt'
        $stamp = Get-SetupPath '.venv/flywire-requirements.sha256'
        $hash = (Get-FileHash -LiteralPath $requirements -Algorithm SHA256).Hash
        if (-not (Test-Path -LiteralPath $stamp) -or (Get-Content -LiteralPath $stamp -Raw).Trim() -ne $hash) {
            Invoke-SetupCommand $venv @('-I', '-m', 'pip', '--isolated', 'install', '--index-url', 'https://pypi.org/simple', '--only-binary=:all:', '--require-hashes', '--no-deps', '--cache-dir', (Get-SetupPath '.local/pip-cache'), '-r', $requirements)
            Set-Content -LiteralPath $stamp -Value $hash -Encoding ASCII
        }
        & $venv -I -c "import numpy, pyarrow; assert numpy.__version__ == '2.1.3'; assert pyarrow.__version__ == '19.0.0'"
        if ($LASTEXITCODE -ne 0) {
            throw 'Python wheels could not load. Check the environment; on Windows a missing VC++ runtime may require https://aka.ms/vs/17/release/vc_redist.x64.exe . Install it with your approval, then rerun setup.'
        }
    }
    if ($inputNames.Count) {
        Invoke-SetupCommand $python (@('-I', (Get-SetupPath 'FlyWire/tools/download-data.py')) + $inputNames)
    }
    if (-not (Test-DataStage 'core')) {
        Write-Host 'Preparing connectivity...'
        Invoke-SetupCommand $node @((Get-SetupPath 'FlyWire/tools/prepare-brain.mjs'))
    }
    if (-not (Test-DataStage 'skeletons')) {
        Write-Host 'Preparing skeletons...'
        Invoke-SetupCommand $venv @('-I', (Get-SetupPath 'FlyWire/tools/prepare-morphology.py'))
    }
    if (-not (Test-DataStage 'overview')) {
        Write-Host 'Preparing GPU overview...'
        Invoke-SetupCommand $node @((Get-SetupPath 'FlyWire/tools/prepare-curved-overview.mjs'))
    }
    if (-not (Test-DataStage 'contacts')) {
        Write-Host 'Preparing synapse contacts...'
        Invoke-SetupCommand $venv @('-I', (Get-SetupPath 'FlyWire/tools/prepare-synapses.py'))
    }
    if (@($stages | Where-Object {
        -not (Test-DataStage $_)
    }).Count) {
        throw 'Prepared data failed completeness checks.'
    }
}
$status.Node = $node
$status.Data = $true
$status.MissingStages = @()
Write-Host 'Ready. Start-FlyWire.cmd launches the brain and desktop fly.'
return $status
