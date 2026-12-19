param([int]$TabHandle = 0, [switch]$ExerciseRetry)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root 'work\project\28_Pin Project V1.1.PrjPcb'
$exe = Join-Path $root 'outputs\AD-Solder\AD-Solder.exe'
$out = Join-Path $root 'work\windows-drag.log'
$err = Join-Path $root 'work\windows-drag.err'
if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw 'Missing public UNO fixture. See README.md.' }
if ($ExerciseRetry) {
    if ($TabHandle) { throw 'Synthetic failures run in a separate test build only.' }
    $dest = Join-Path $root 'work\recovery-test'
    $release = Split-Path -Parent $exe
    $out = Join-Path $root 'work\windows-recovery.log'
    $err = Join-Path $root 'work\windows-recovery.err'
    $null = [IO.Directory]::CreateDirectory((Join-Path $dest 'runtimes\win-x64\native'))
    foreach ($file in @('AD-Solder.exe', 'AD-Solder.dll', 'AD-Solder.deps.json', 'AD-Solder.runtimeconfig.json',
        'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'runtimes\win-x64\native\WebView2Loader.dll')) {
        Copy-Item -LiteralPath (Join-Path $release $file) -Destination (Join-Path $dest $file)
    }
    $exe = Join-Path $dest 'AD-Solder.exe'
    # Only the first attempt sees the injected failures. The retry must read
    # the original project and model, with all ordinary checks still enabled.
    $simulate = @'
<script>
if (window.solderConversionOnly) {
  chrome.webview.addEventListener('message', event => {
    if (event.data.startsWith('step:9\n')) {
      event.stopImmediatePropagation()
      chrome.webview.postMessage('step:9\n')
    }
  })
} else {
  const send = Worker.prototype.postMessage
  Worker.prototype.postMessage = function(message, ...options) {
    if (message.data && message.sheets?.length === 4) {
      const sheets = message.sheets.slice()
      sheets[2] = { ...sheets[2], data: new ArrayBuffer(1) }
      return send.call(this, {...message, sheets}, ...options)
    }
    return send.call(this, message, ...options)
  }
}
</script>
'@
    $html = Get-Content -LiteralPath (Join-Path $release 'AD-Solder.html') -Raw
    $html.Replace('</head>', $simulate + '</head>') | Set-Content -LiteralPath (Join-Path $dest 'AD-Solder.html') -Encoding utf8
}
$arguments = '--smoke '
if ($TabHandle) { $arguments += "--ad-tab $TabHandle " }
$arguments += '"' + $source + '"'
$test = Start-Process -FilePath $exe -ArgumentList $arguments -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $out -RedirectStandardError $err
if (-not $test.WaitForExit(165000)) { throw 'WebView2 test timed out' }
$lines = @(Get-Content -LiteralPath $out -Encoding utf8)
$lines
Get-Content -LiteralPath $err -Encoding utf8
if ($test.ExitCode -ne 0) { throw "WebView2 exited with $($test.ExitCode)" }
if ($lines.Count -lt 2 -or $lines[0] -notmatch '^WebView2 3D drag: (\d+) -> (\d+) degrees$') {
    throw 'Missing 3D drag measurement'
}
if ([int]$Matches[1] -ge 90 -or [int]$Matches[2] -le 90 -or
    [Math]::Abs([int]$Matches[1] + [int]$Matches[2] - 180) -gt 2) { throw 'Did not turn the board over' }
$result = $lines[-1] | ConvertFrom-Json
if (-not $result.loaded -or $result.parts -ne 106 -or $result.sheets -ne 4 -or
    $result.matched -ne 106 -or $result.omitted -ne 0 -or $result.sheet -ne 3 -or
    $result.selectedMatches -ne 106 -or $result.models -notmatch 'STEP 95.*AD 轮廓 1.*估算 0.*323') {
    throw 'Unexpected public project, linkage or 3D model counts'
}
if ($ExerciseRetry -and ($result.sheetRetries -lt 1 -or $result.modelRetries -lt 1)) {
    throw 'Expected both the schematic and model recovery paths to run'
}
