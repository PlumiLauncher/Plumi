# Create a signed Tauri updater bundle with a public HTTPS feed.
param([Parameter(Mandatory)][uri]$Feed,[Parameter(Mandatory)][string]$PublicKeyFile)
$ErrorActionPreference='Stop'
if ($Feed.Scheme -ne 'https' -or $Feed.UserInfo -or $Feed.Fragment) {throw 'Use an HTTPS feed without credentials or fragments'}
if (!$env:TAURI_SIGNING_PRIVATE_KEY) {throw 'Load the signing key into the release environment first.'}
if ($env:PLUMI_TEST_HOST) {throw 'Clear PLUMI_TEST_HOST before building a release.'}
$key=(Get-Content -LiteralPath $PublicKeyFile -Raw).Trim()
if (!$key -or $key -match 'PRIVATE KEY') {throw 'Provide the public updater key.'}
Set-Location (Resolve-Path "$PSScriptRoot/../..")
$cfg=@{bundle=@{createUpdaterArtifacts=$true};plugins=@{updater=@{pubkey=$key;endpoints=@($Feed.AbsoluteUri)}}}
$path=Join-Path $PWD 'src-tauri/updater.local.json'
[System.IO.File]::WriteAllText($path,($cfg | ConvertTo-Json -Depth 6))
npm.cmd run tauri -- build --config $path --bundles nsis
if ($LASTEXITCODE) { throw 'Release build failed.' }
