$ErrorActionPreference = 'Stop'
$outputDirectory = Join-Path $PSScriptRoot 'bin'
$outputFile = Join-Path $outputDirectory 'FlyBrainGpu.exe'
$objectFile = Join-Path $outputDirectory 'brain.obj'
$sources = @((Join-Path $PSScriptRoot 'brain.cpp'), (Join-Path $PSScriptRoot 'brain.hlsl'), $PSCommandPath)
foreach ($target in (@($outputFile, $objectFile) + $sources)) {
    for ($parent = $target; $parent; $parent = [IO.Path]::GetDirectoryName($parent)) {
        if ((Test-Path -LiteralPath $parent) -and ((Get-Item -LiteralPath $parent).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Reparse point refused: $parent"
        }
    }
}
if (Test-Path -LiteralPath $outputFile) {
    $latestSource = ($sources | ForEach-Object { (Get-Item -LiteralPath $_).LastWriteTimeUtc } | Sort-Object -Descending | Select-Object -First 1)
    if ((Get-Item -LiteralPath $outputFile).LastWriteTimeUtc -ge $latestSource) {
        Write-Host "Up to date: $outputFile"
        return
    }
}
$vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
if (-not (Test-Path -LiteralPath $vswhere)) { throw 'MSVC C++ Build Tools and Windows SDK are required for GPU build.' }
$visualStudio = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $visualStudio) { throw 'Install the MSVC C++ toolchain to build the GPU engine.' }
$tools = (Get-ChildItem -LiteralPath (Join-Path $visualStudio 'VC\Tools\MSVC') -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName
$kit = 'C:\Program Files (x86)\Windows Kits\10'
$sdk = Get-ChildItem -LiteralPath (Join-Path $kit 'Lib') -Directory | Where-Object {
    (Test-Path -LiteralPath (Join-Path $_.FullName 'um\x64\d3d11.lib')) -and
    (Test-Path -LiteralPath (Join-Path $kit ('Include\' + $_.Name + '\um\Windows.h')))
} | Sort-Object Name -Descending | Select-Object -First 1
if (-not $sdk) { throw 'Windows SDK with Direct3D 11 headers/libraries is required.' }
New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
$include = Join-Path $kit ('Include\' + $sdk.Name)
$compiler = Join-Path $tools 'bin\Hostx64\x64\cl.exe'
& $compiler /nologo /std:c++17 /O2 /MT /EHsc /fp:precise /c "/I$(Join-Path $tools 'include')" "/I$include\ucrt" "/I$include\shared" "/I$include\um" "/I$include\winrt" "/Fo$objectFile" (Join-Path $PSScriptRoot 'brain.cpp')
if ($LASTEXITCODE -ne 0) { throw 'GPU engine compilation failed.' }
& (Join-Path $tools 'bin\Hostx64\x64\link.exe') /nologo "/OUT:$outputFile" "/LIBPATH:$(Join-Path $tools 'lib\x64')" "/LIBPATH:$($sdk.FullName)\ucrt\x64" "/LIBPATH:$($sdk.FullName)\um\x64" $objectFile d3d11.lib dxgi.lib d3dcompiler.lib kernel32.lib
if ($LASTEXITCODE -ne 0) { throw 'GPU engine linking failed.' }
Write-Host "Built: $outputFile"

