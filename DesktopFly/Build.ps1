$ErrorActionPreference = 'Stop'
$projectRoot = (Get-Item -LiteralPath $PSScriptRoot).FullName
$sourceFiles = @('FlyWindow.cs', 'FlySprites.cs', 'FlyAnimation.cs', 'LayeredSprite.cs', 'BrainBridge.cs', 'DesktopScene.cs', 'ScreenPerception.cs') | ForEach-Object {
    Join-Path $projectRoot $_
}
$outputDirectory = Join-Path $projectRoot 'bin'
$outputFile = Join-Path $outputDirectory 'NeuroFly.exe'
$iconFile = Join-Path $projectRoot 'assets/neurofly.ico'
$iconBuilder = Join-Path $outputDirectory 'IconBuilder.exe'
$iconSource = Join-Path $projectRoot 'IconBuilder.cs'
foreach ($entry in (@($projectRoot, (Join-Path $projectRoot 'assets'), $outputDirectory, $outputFile, $iconFile, $iconBuilder, $iconSource) + $sourceFiles)) {
    if ((Test-Path -LiteralPath $entry) -and ((Get-Item -LiteralPath $entry).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Reparse point refused: $entry"
    }
}
foreach ($asset in Get-ChildItem -LiteralPath (Join-Path $projectRoot 'assets') -Filter '*.png') {
    if ($asset.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "Sprite reparse point refused: $($asset.Name)"
    }
}
if (-not (Test-Path -LiteralPath $outputDirectory)) {
    New-Item -ItemType Directory -Path $outputDirectory | Out-Null
}
$frameworkDirectory = [Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()
$compiler = Join-Path $frameworkDirectory 'csc.exe'
& $compiler /nologo /codepage:65001 /reference:System.Drawing.dll "/out:$iconBuilder" $iconSource (Join-Path $projectRoot 'FlySprites.cs') (Join-Path $projectRoot 'FlyAnimation.cs')
if ($LASTEXITCODE -ne 0) { throw 'Icon builder compilation failed.' }
& $iconBuilder (Join-Path $projectRoot 'assets') $iconFile
if ($LASTEXITCODE -ne 0) { throw 'Icon generation failed.' }
& $compiler /nologo /codepage:65001 /target:winexe /optimize+ /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll "/win32icon:$iconFile" "/reference:$(Join-Path $frameworkDirectory 'WPF\UIAutomationClient.dll')" "/reference:$(Join-Path $frameworkDirectory 'WPF\UIAutomationTypes.dll')" "/reference:$(Join-Path $frameworkDirectory 'WPF\WindowsBase.dll')" "/out:$outputFile" @sourceFiles
if ($LASTEXITCODE -ne 0) {
    throw 'Compilation failed.'
}
Write-Host "Built: $outputFile"
