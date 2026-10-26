$ErrorActionPreference = 'Stop'
$assets = Join-Path $PSScriptRoot 'assets'
$sources = @('FlyAnimation.cs', 'FlySprites.cs') | ForEach-Object {
    Join-Path $PSScriptRoot $_
}
$previewPath = Join-Path $assets 'sprite-preview.png'
foreach ($path in (@($PSScriptRoot, $assets, $previewPath) + $sources)) {
    if ((Test-Path -LiteralPath $path) -and ((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Reparse point refused: $path"
    }
}
Add-Type -Path $sources -ReferencedAssemblies System.Drawing
$sprites = New-Object FlySprites $assets
try {
    $sprites.SavePreview($previewPath)
} finally {
    $sprites.Dispose()
}
Write-Host "Sprite preview: $previewPath"
