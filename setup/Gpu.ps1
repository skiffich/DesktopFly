param([string[]]$ApplicationPath = @(), [switch]$Apply)
$ErrorActionPreference = 'Stop'
$preferences = 'HKCU:\Software\Microsoft\DirectX\UserGpuPreferences'
function Get-GpuValue([string]$Path, [string]$Name) {
    try { Get-ItemPropertyValue -LiteralPath $Path -Name $Name -ErrorAction Stop }
    catch [System.Management.Automation.PSArgumentException] { return $null }
    catch [System.Management.Automation.ItemNotFoundException] { return $null }
}
if (-not $ApplicationPath.Count) {
    $ApplicationPath = @([IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../DesktopFly/bin/NeuroFly.exe')))
    $browser = (Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice' -ErrorAction SilentlyContinue).ProgId
    if ($browser -match '^[a-zA-Z0-9_.-]+$') {
        $command = Get-GpuValue "Registry::HKEY_CLASSES_ROOT\$browser\shell\open\command" '(default)'
        if ($command -match '^\s*"([^"]+\.exe)"') { $ApplicationPath += $Matches[1] }
    }
    $ApplicationPath += @(Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" | Where-Object {
        $_.ExecutablePath -like '*\WindowsApps\OpenAI.Codex_*\app\ChatGPT.exe'
    } | Select-Object -ExpandProperty ExecutablePath -Unique)
}
foreach ($application in ($ApplicationPath | Sort-Object -Unique)) {
    if ($application -notmatch '^[a-zA-Z]:\\' -or [IO.Path]::GetExtension($application) -ne '.exe') {
        throw 'Expected an absolute local executable path'
    }
    $path = [IO.Path]::GetFullPath($application)
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Application not found: $path" }
    $previous = if (Test-Path -LiteralPath $preferences) {
        Get-GpuValue $preferences $path
    }
    $flags = @(([string]$previous -split ';') | Where-Object { $_ -and $_ -notmatch '^GpuPreference=' })
    $value = (($flags + @('GpuPreference=2')) -join ';') + ';'
    if ($Apply -and $previous -ne $value) {
        if (-not (Test-Path -LiteralPath $preferences)) { New-Item -Path $preferences -Force | Out-Null }
        New-ItemProperty -LiteralPath $preferences -Name $path -Value $value -PropertyType String -Force | Out-Null
    }
    [pscustomobject]@{Application=$path;Preference=$value;Applied=[bool]$Apply}
}
