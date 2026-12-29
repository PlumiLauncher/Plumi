# Build one self-contained application package using the inbox .NET Framework.
# Run after building the Rust host, frontend, notices and Windows preview.
param([string]$Destination)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$ui = (Resolve-Path "$PSScriptRoot/../..").Path
$preview = Join-Path $ui 'preview'
if (!$Destination) { $Destination = $preview }
$out = (Resolve-Path -LiteralPath $Destination).Path
$version = (Get-Content -LiteralPath "$ui/package.json" -Raw | ConvertFrom-Json).version
$exe = Join-Path $out "Plumi-$version-x64.exe"
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'

# Only the explicitly named redistributables and fresh Vite assets belong here.
# Do not package an entire preview directory. It can contain user data.
$files = [ordered]@{
    'Plumi.exe' = "$preview/Plumi.exe"
    'host.exe' = "$preview/host.exe"
    'Microsoft.Web.WebView2.Core.dll' = "$preview/Microsoft.Web.WebView2.Core.dll"
    'Microsoft.Web.WebView2.Wpf.dll' = "$preview/Microsoft.Web.WebView2.Wpf.dll"
    'WebView2Loader.dll' = "$preview/WebView2Loader.dll"
    'NOTICE.txt' = "$ui/NOTICE.txt"
    'LICENSE' = "$ui/../../LICENSE"
    'dist/index.html' = "$ui/dist/index.html"
}
foreach ($file in Get-ChildItem "$ui/dist/assets" -File | Sort-Object Name) {
    if ($file.Name -cnotmatch '^[A-Za-z0-9_-]+\.(js|css|png|woff2|webp|svg)$') {
        throw "Unexpected build asset $($file.Name)"
    }
    $files["dist/assets/$($file.Name)"] = $file.FullName
}
if ($files.Count -le 8) { throw "Build the frontend before packaging." }
$resource = Join-Path $preview ("runtime-" + [guid]::NewGuid().ToString('N') + ".zip")
try {
    $zip = [IO.Compression.ZipFile]::Open($resource, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($item in $files.GetEnumerator()) {
            $file = Get-Item -LiteralPath $item.Value
            if (!$file.Length -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                throw "Missing or linked package input $($item.Key)"
            }
            $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip, $file.FullName, $item.Key, [IO.Compression.CompressionLevel]::Optimal)
        }
    } finally { $zip.Dispose() }
    & $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /out:"$exe" /win32icon:"$ui\src-tauri\icons\icon.ico" /reference:System.IO.Compression.dll /reference:System.Windows.Forms.dll "/resource:$resource,Plumi.Runtime" "$PSScriptRoot\Portable.cs"
    if ($LASTEXITCODE) { throw 'The single-file preview build failed.' }
    if ((Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -ne "$version.0") {
        throw "Check the assembly versions in Portable.cs and Preview.cs."
    }
    Write-Output $exe
} finally {
    if (Test-Path -LiteralPath $resource) { Remove-Item -LiteralPath $resource }
}
