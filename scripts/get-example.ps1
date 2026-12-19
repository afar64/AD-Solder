#Requires -Version 7.0
# Download only the six design documents used by the optional UNO tutorial.
# No third-party scripts, output jobs, libraries or archives are executed.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$work = Join-Path $root 'work'
$folder = Join-Path $work 'project'
$commit = 'd0ec36bfc839593b0354060bf075f7a49a5283ae'
$base = "https://raw.githubusercontent.com/Mehdi-KHALFALLAH/My-Arduino-UNO-Design/$commit/Design%20Files/28_Pin%20Project%20V1.1/"
$pcb = '28Pins_Project_1.1_PCB.PcbDoc'
$project = '28_Pin Project V1.1.PrjPcb'
$sources = [ordered]@{
    '28_Pin Project V1.1.PrjPcb'       = '28AA7285653B6EF1BFFDDE2A01F5B4812FB13E792C1D7E3881847E172B7BC613'
    '28Pins_Project_1.1_PCB.PcbDoc'    = '1BA319A8E9DDC2E5E9E71BA7C1DE1D7CF28B66796487F1A2366F5CC8067D11AB'
    '[01] - COVER PAGE.SchDoc'         = '28E407BBFEDEA7DC073CDF59742FE009E400378699EFC9F0740C58FEC392104D'
    '[02] - BLOCK DIAGRAM.SchDoc'      = 'D4293CC0DBAE41C20A061D410C1C1CF8C8B39E3C30B53C272E230BFCF9C54E76'
    '[03] - 28PINS SHEMATIC.SchDoc'    = '8F74AD0E57C90620D6EEFBEB406BAC9391DAA8F0B487B305CA606564F2F52821'
    '[04] - REVISION HISTORY.SchDoc'   = 'F02E64BD3A96C318D20ECA90A2C311FC665513322507EA872B71E030CAE1359D'
}

function Test-ExistingSource([string]$File, [string]$Hash) {
    if (-not (Test-Path -LiteralPath $File)) { return $false }
    if ([IO.File]::GetAttributes($File).HasFlag([IO.FileAttributes]::ReparsePoint) -or
        -not [IO.File]::Exists($File) -or (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash -ne $Hash) {
        throw "已有文件与公开样板不同，已停止。请在另一份干净的源码目录中运行。$File"
    }
    return $true
}

foreach ($dir in $work, $folder) {
    if ((Test-Path -LiteralPath $dir) -and [IO.File]::GetAttributes($dir).HasFlag([IO.FileAttributes]::ReparsePoint)) {
        throw "样板目录不能是链接。$dir"
    }
    $null = [IO.Directory]::CreateDirectory($dir)
}
$copy = Join-Path $work 'uno.PcbDoc'
$hasCopy = Test-ExistingSource $copy $sources[$pcb]
$pending = @($sources.Keys | Where-Object {
    -not (Test-ExistingSource (Join-Path $folder $_) $sources[$_])
})
foreach ($name in $pending) {
    Write-Output "下载并验证 $name"
    $url = $base + [uri]::EscapeDataString($name)
    $response = Invoke-WebRequest -Uri $url -TimeoutSec 90
    $bytes = $response.RawContentStream.ToArray()
    if ([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)) -ne $sources[$name]) {
        throw "文件校验失败，未写入 $name"
    }
    $file = [IO.File]::Open((Join-Path $folder $name), [IO.FileMode]::CreateNew)
    try { $file.Write($bytes, 0, $bytes.Length) } finally { $file.Dispose() }
}
if (-not $hasCopy) { [IO.File]::Copy((Join-Path $folder $pcb), $copy, $false) }
Write-Output "已核对 6 份公开设计文件。请打开 $(Join-Path $folder $project)"
