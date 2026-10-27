$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot '../setup/Gpu.ps1'
$application = Join-Path $PSScriptRoot 'bin/gpu-preference-test.exe'
foreach ($target in @($application,(Split-Path $application))) {
    if ((Test-Path -LiteralPath $target) -and ((Get-Item -LiteralPath $target).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Reparse point refused' }
}
if (-not (Test-Path -LiteralPath (Split-Path $application))) {
    New-Item -ItemType Directory -Path (Split-Path $application) | Out-Null
}
Set-Content -LiteralPath $application -Value 'Non-executable fixture, never launched.'
$global:gpuTestWrites = @()
function Test-Path([string]$LiteralPath, [string]$PathType = 'Any') {
    if ($LiteralPath -eq 'HKCU:\Software\Microsoft\DirectX\UserGpuPreferences') { return $true }
    Microsoft.PowerShell.Management\Test-Path -LiteralPath $LiteralPath -PathType $PathType
}
function Get-ItemPropertyValue { return 'AutoHDREnable=1;GpuPreference=1;' }
function New-ItemProperty($LiteralPath,$Name,$Value,$PropertyType,[switch]$Force) {
    if ($LiteralPath -ne 'HKCU:\Software\Microsoft\DirectX\UserGpuPreferences') { throw 'Unexpected registry target' }
    $global:gpuTestWrites += [pscustomobject]@{Name=$Name;Value=$Value}
}
try {
    $preview = & $script -ApplicationPath $application
    if ($gpuTestWrites.Count -or $preview.Applied) { throw 'Preview wrote settings' }
    & $script -ApplicationPath $application -Apply | Out-Null
    if ($gpuTestWrites.Count -ne 1 -or $gpuTestWrites[0].Name -ne $application -or
        $gpuTestWrites[0].Value -ne 'AutoHDREnable=1;GpuPreference=2;') { throw 'Preference update failed' }
    foreach ($invalid in @('relative.exe','\\server\app.exe',(Join-Path $PSScriptRoot 'missing.exe'))) {
        $rejected = $false
        try { & $script -ApplicationPath $invalid -Apply | Out-Null } catch { $rejected = $true }
        if (-not $rejected -or $gpuTestWrites.Count -ne 1) { throw 'Invalid application changed preferences' }
    }
} finally {
    Remove-Item -LiteralPath $application
    Remove-Variable -Name gpuTestWrites -Scope Global
}
Write-Output 'PASS: GPU preference preview, exact registry scope, preserved flags and rejected invalid paths. No real registry writes.'
