#Requires -Version 7.0
param([switch]$WebOnly)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $root
try {
    if (-not (Get-Command node.exe -ErrorAction SilentlyContinue) -or
        -not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
        throw '请先安装 Node.js 24（含 npm），然后重新打开终端。'
    }
    if ([int](node.exe -p 'process.versions.node.split(".")[0]') -lt 24) {
        throw '快速构建脚本面向 Node.js 24 及以上版本。'
    }
    if (-not $WebOnly) {
        if (-not (Get-Command dotnet.exe -ErrorAction SilentlyContinue) -or
            -not (dotnet.exe --list-sdks | Where-Object { $_ -match '^10\.' })) {
            throw '完整构建需要 .NET 10 SDK x64。只构建离线页面可加 -WebOnly。'
        }
        if ($root.Contains("'")) { throw 'AD 脚本路径不能包含英文单引号，请换一个解压目录。' }
        $exe = Join-Path $root 'outputs\AD-Solder\AD-Solder.exe'
        if (Get-Process -Name AD-Solder -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) {
            throw '请先关闭此目录对应的焊接标签和独立版程序。'
        }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $root 'node_modules'))) {
        npm.cmd ci --ignore-scripts --no-audit --no-fund
        if ($LASTEXITCODE) { throw 'npm 安装失败。请检查上面的错误和网络连接。' }
    } else {
        npm.cmd ls --depth=0
        if ($LASTEXITCODE) { throw '已有依赖不完整或版本不匹配。请在新解压的目录中构建。' }
    }
    if ($WebOnly) {
        npm.cmd run build
        if ($LASTEXITCODE) { throw '离线页构建失败。' }
        Write-Output "已生成 $root\outputs\AD-Solder.html"
    } else {
        npm.cmd run build:windows
        if ($LASTEXITCODE) { throw 'Windows 构建失败。请检查上面的首条错误。' }
        Write-Output "请在 AD 24 中打开工程，再运行 $root\outputs\AD-Solder\Run-AD24.cmd"
    }
} finally {
    Pop-Location
}
