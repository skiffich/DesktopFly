$ErrorActionPreference = 'Stop'
$outputDirectory = Join-Path $PSScriptRoot 'bin'
$desktopDirectory = Join-Path $PSScriptRoot '../DesktopFly'
$compiler = Join-Path ([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()) 'csc.exe'
$suites = @(
@{Name='DesktopSceneTests';Sources=@('DesktopScene.cs','ScreenPerception.cs');Arguments=@()},
@{
    Name = 'FlyAnimationTests'
    Sources = @('FlySprites.cs', 'FlyAnimation.cs', 'BrainBridge.cs')
    Arguments = @((Join-Path $desktopDirectory 'assets'))
},
@{
    Name = 'ScreenPerceptionTests'
    Sources = @('ScreenPerception.cs')
    Arguments = @()
}
)
foreach ($suite in $suites) {
    $outputFile = Join-Path $outputDirectory ($suite.Name + '.exe')
    foreach ($path in @($PSScriptRoot, $outputDirectory, $outputFile)) {
        if ((Test-Path -LiteralPath $path) -and ((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Reparse point refused: $path"
        }
    }
    if (-not (Test-Path -LiteralPath $outputDirectory)) {
        New-Item -ItemType Directory -Path $outputDirectory | Out-Null
    }
    $sources = @((Join-Path $PSScriptRoot ($suite.Name + '.cs'))) + @($suite.Sources | ForEach-Object {
        Join-Path $desktopDirectory $_
    })
    & $compiler /nologo /codepage:65001 /reference:System.Drawing.dll /reference:System.Web.Extensions.dll /reference:System.Windows.Forms.dll "/reference:$([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory())WPF/UIAutomationClient.dll" "/reference:$([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory())WPF/UIAutomationTypes.dll" "/reference:$([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory())WPF/WindowsBase.dll" "/out:$outputFile" @sources
    if ($LASTEXITCODE -ne 0) {
        throw "Compilation failed: $($suite.Name)"
    }
    $testArguments = $suite.Arguments
    & $outputFile @testArguments
    if ($LASTEXITCODE -ne 0) {
        throw "Tests failed: $($suite.Name)"
    }
}
