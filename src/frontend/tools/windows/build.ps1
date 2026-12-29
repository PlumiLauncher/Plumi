$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$sdk=Join-Path $HOME '.nuget\packages\microsoft.web.webview2\1.0.3179.45'
$libs=Join-Path $sdk 'lib\net462'
if(!(Test-Path "$libs\Microsoft.Web.WebView2.Wpf.dll")){throw 'Restore Microsoft.Web.WebView2 1.0.3179.45 with dotnet restore tools/windows/Dependencies.csproj'}
$out=Join-Path $root 'preview'
New-Item -ItemType Directory $out -Force | Out-Null
& "$framework\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /out:"$out\Plumi.exe" /win32icon:"$root\src-tauri\icons\icon.ico" /reference:"$framework\WPF\WindowsBase.dll" /reference:"$framework\WPF\PresentationCore.dll" /reference:"$framework\WPF\PresentationFramework.dll" /reference:System.Xaml.dll /reference:System.Web.Extensions.dll /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:"$libs\Microsoft.Web.WebView2.Core.dll" /reference:"$libs\Microsoft.Web.WebView2.Wpf.dll" "$PSScriptRoot\Preview.cs"
if ($LASTEXITCODE) { throw 'Failed to compile the WebView2 harness' }
Copy-Item -LiteralPath "$libs\Microsoft.Web.WebView2.Core.dll","$libs\Microsoft.Web.WebView2.Wpf.dll","$sdk\runtimes\win-x64\native\WebView2Loader.dll" -Destination $out -Force
$target=if($env:CARGO_TARGET_DIR){$env:CARGO_TARGET_DIR}else{Join-Path $root '..\..\target'}
Copy-Item -LiteralPath "$target\release\host.exe" -Destination $out -Force
if(Test-Path "$root\dist"){ Copy-Item -LiteralPath "$root\dist" -Destination $out -Force -Recurse }
