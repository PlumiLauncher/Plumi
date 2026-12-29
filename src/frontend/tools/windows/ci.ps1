$ErrorActionPreference = 'Stop'
Set-Location (Resolve-Path "$PSScriptRoot/../..")
function Invoke-PlumiCheck {
    param([scriptblock]$Command)
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "Verification failed on $Command" }
}
Invoke-PlumiCheck { npm.cmd install --no-fund }
Invoke-PlumiCheck { npm.cmd run check }
Invoke-PlumiCheck { npm.cmd test }
Invoke-PlumiCheck { npm.cmd run build }
Invoke-PlumiCheck { cargo fmt --manifest-path ../../Cargo.toml --all -- --check }
Invoke-PlumiCheck { cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check }
Invoke-PlumiCheck { cargo clippy --locked --manifest-path ../../Cargo.toml --all-targets -- -D warnings }
Invoke-PlumiCheck { cargo test --locked --manifest-path ../../Cargo.toml }
Invoke-PlumiCheck { cargo check --manifest-path src-tauri/Cargo.toml }
Invoke-PlumiCheck { cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings }
Invoke-PlumiCheck { npm.cmd run dist }
