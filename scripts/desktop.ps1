$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$dest=Join-Path $root 'outputs\AD-Solder'
$project=Join-Path $root 'desktop\AD-Solder.csproj'
$cache=Join-Path $root 'work\packages'
$props=@("-p:BaseIntermediateOutputPath=$root\work\obj\", "-p:BaseOutputPath=$root\work\bin\")
dotnet restore $project --locked-mode --packages $cache @props
if ($LASTEXITCODE -ne 0) {throw 'Desktop restore failed'}
dotnet publish $project -c Release --no-restore --no-self-contained -o $dest @props
if ($LASTEXITCODE -ne 0) {throw 'Desktop build failed'}
Copy-Item -LiteralPath (Join-Path $root 'outputs\AD-Solder.html') -Destination $dest

$licenses=Join-Path $dest 'licenses'
if(-not(Test-Path -LiteralPath $licenses)){$null=New-Item -ItemType Directory -Path $licenses}
Copy-Item -LiteralPath (Join-Path $root 'LICENSE') -Destination (Join-Path $licenses 'AGPL-3.0-or-later.txt')
Copy-Item -LiteralPath (Join-Path $root 'node_modules\altium-toolkit\LICENSES\GPL-3.0-or-later.txt') -Destination $licenses
Copy-Item -LiteralPath (Join-Path $root 'node_modules\circuitjson-toolkit\LICENSES\CC-BY-SA-4.0.txt') -Destination $licenses
Copy-Item -LiteralPath (Join-Path $root 'THIRD_PARTY_NOTICES.md') -Destination $licenses
foreach($file in @('LICENSE.txt','NOTICE.txt')){
    Copy-Item -LiteralPath (Join-Path $cache "microsoft.web.webview2\1.0.3719.77\$file") -Destination (Join-Path $licenses "WebView2-$file")
}
foreach($package in @('altium-toolkit','circuitjson-toolkit','three','fflate')){
    foreach($file in @('LICENSE','NOTICE.md')){
        $src=Join-Path $root "node_modules\$package\$file"
        if(Test-Path -LiteralPath $src){Copy-Item -LiteralPath $src -Destination (Join-Path $licenses "$package-$file")}
    }
}
foreach($file in @('license.occt-import-js.txt','license.occt.txt','OCCT_LGPL_EXCEPTION.txt')){
    Copy-Item -LiteralPath (Join-Path $root "node_modules\@sunbox\occt-import-js\dist\$file") -Destination $licenses
}
