#Requires -Version 7.0
param(
    [string]$AdPath,
    [switch]$Check
)
$ErrorActionPreference = 'Stop'

function Test-Ad24Executable([string]$Path) {
    if (-not $Path -or -not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
    $file = Get-Item -LiteralPath $Path
    return $file.Name -eq 'X2.EXE' -and $file.VersionInfo.FileMajorPart -eq 24 -and
        $file.VersionInfo.ProductName -like 'Altium Designer*'
}

$project = Join-Path $PSScriptRoot 'AD-Solder.PrjScr'
foreach ($name in 'AD-Solder.PrjScr','Solder.pas','Solder.dfm','AD-Solder.3D','AD-Solder.exe','AD-Solder.html') {
    if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $name) -PathType Leaf)) {
        throw "缺少 $name。请在源码根目录运行 npm run build:windows，再使用输出目录中的启动器。"
    }
}
if ($AdPath) {
    if (-not (Test-Ad24Executable $AdPath)) { throw '请指定 Altium Designer 24 安装目录中的 X2.EXE。' }
    $AdPath = (Resolve-Path -LiteralPath $AdPath).Path
} else {
    $running = @(Get-Process -Name X2 -ErrorAction SilentlyContinue |
        Where-Object { Test-Ad24Executable $_.Path })
    if ($running.Count -gt 1) {
        throw '检测到多个 AD 24 实例。请在目标实例中从 AD-Solder.PrjScr 运行 RunSolder。'
    }
    $AdPath = if ($running.Count) { $running[0].Path } else { Join-Path $env:ProgramFiles 'Altium\AD24\X2.EXE' }
    if (-not (Test-Ad24Executable $AdPath)) {
        throw '没有找到 AD 24。请先在 AD 中打开工程，或使用 -AdPath 指定 X2.EXE。'
    }
}
if ($Check) {
    Write-Output "AD $((Get-Item -LiteralPath $AdPath).VersionInfo.FileVersion) | $AdPath"
    Write-Output "RunSolder | $project"
    return
}
$argument = '"-RScriptingSystem:RunScript(ProjectName=' + $project + '|ProcName=Solder.pas>RunSolder)"'
Start-Process -FilePath $AdPath -ArgumentList $argument
