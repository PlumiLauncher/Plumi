# Windows preview build and verification

The primary desktop application uses Tauri 2. This optional Windows-only harness exercises the same UI and Rust engine through a private child process. It runs against a local WebView2 virtual host. It uses a small translation adapter for the same eight dictionaries and has no updater. It requires the .NET Framework WPF components and the Microsoft Edge WebView2 Runtime on the test PC.

To build the preview use Windows x64, the .NET 8 or 9 SDK, .NET Framework 4.8, Python 3.11 or later, Rust MSVC, the Windows SDK and Node.js 24. Use a clean checkout. Run from the repository root in PowerShell and stop if any command fails.

```powershell
cargo build --release --locked --bin host
Set-Location src/frontend
npm.cmd install
dotnet restore tools/windows/Dependencies.csproj
$env:PLUMI_TEST_HOST = '1'
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.preview.json
node node_modules/vite/bin/vite.js build
Remove-Item Env:PLUMI_TEST_HOST
python tools/notices.py
./tools/windows/build.ps1
$exe = ./tools/windows/portable.ps1
Get-FileHash -LiteralPath $exe -Algorithm SHA256
```

The output is `src/frontend/preview/Plumi-0.2.1-x64.exe`. This is the file to copy to a clean PC. The smaller `preview/Plumi.exe` is an intermediate build that needs adjacent files. The single-file package includes the Rust host, WebView2 SDK libraries and loader, UI assets, license and notices. Windows supplies .NET Framework and the WebView2 Runtime.

On first launch Plumi extracts these components into a versioned runtime in `%LOCALAPPDATA%\app.plumi.preview`. Later launches compare cached files to the embedded package. An incomplete or changed copy is skipped. Previous builds may still be referenced by game shortcuts or Windows startup. Disable startup in Settings and exit from the tray before retiring a build. Keep the parent data folder to preserve your profile and library.

## Test the packaged EXE

Close the preview first. Run from `src/frontend` and use the same PowerShell session.

```powershell
$scratch = New-Item -ItemType Directory -Path (Join-Path ./preview ([guid]::NewGuid().ToString('N')))
$copy = Copy-Item -LiteralPath $exe -Destination $scratch.FullName -PassThru
$test = Start-Process -FilePath $copy.FullName -ArgumentList '--smoke-test' -WindowStyle Hidden -PassThru
if (!$test.WaitForExit(95000) -or $test.ExitCode -ne 0) { throw 'Packaged preview failed' }
Get-Content (Join-Path $scratch.FullName 'test-runtime/test-result.txt')
```

Expect `Passed`. The smoke test uses an isolated database and a local test runtime. It reads real installed titles and never launches them. It checks profile creation, themes, avatar cropping and removal, search and the game editor. When games are available it also exercises favorites, categories, list and grid views and details. Keep diagnostic screenshots and the test WebView directory private.

## Optional MSI

For an internal MSI build, first generate the notices and build the preview. Then run

```powershell
$msi = ./tools/windows/package-preview.ps1
./tools/windows/verify-preview.ps1 -Package $msi -Scratch ./preview
```

The verifier extracts and compares the embedded files. Separately test install, upgrade and uninstall in a disposable Windows VM before distribution. Remove older preview installers before installing this preview. The preview uses `%LOCALAPPDATA%\app.plumi.preview` for application data.
