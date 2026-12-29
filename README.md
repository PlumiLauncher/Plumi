<div align="center">
  <img src="assets/plumi.png" alt="Plumi" width="112" />
  <h1>Plumi</h1>
  <p><strong>All your games. One little universe.</strong></p>
  <p>A local Windows launcher for the games already on your PC.</p>
  <p>
    <a href="../../releases"><img alt="Windows previews" src="https://img.shields.io/badge/Windows-Previews-87CEFA?style=flat-square" /></a>
    <img alt="Built with Rust" src="https://img.shields.io/badge/Built_with-Rust-36363D?style=flat-square&amp;logo=rust" />
    <a href="LICENSE"><img alt="Plumi Source-Available License 1.0" src="https://img.shields.io/badge/License-PSAL_1.0-36363D?style=flat-square" /></a>
  </p>
  <p><a href="#getting-started">Getting started</a> · <a href="#game-detection">Game detection</a> · <a href="#development">Development</a> · <a href="#privacy">Privacy</a></p>
</div>

## Getting started

The single-file Windows preview runs on Windows 10 or 11 x64 with .NET Framework 4.8 and [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Save the EXE anywhere on your PC and double-click it. It runs as your Windows user and unpacks its application files under `%LOCALAPPDATA%\app.plumi.preview\runtime`. No separate ZIP extraction or administrator access is needed.

The preview uses the Windows WebView2 host with Plumi’s React UI and Rust engine. It is unsigned, so Windows may display an unknown publisher warning. It shares local data with older Windows previews and has no automatic updater. Exit an older preview from the tray before starting a new one.

Open Plumi, choose a display name and pick a theme. The launcher remembers your local profile. You can skip setup and let the scan finish in the background.

- **Library** shows installed titles from every supported source. Refresh scans all sources. Use Settings → Library → Game directories for nonstandard locations, or Add game for a specific executable.
- **Favorites** collects games marked with a heart. Drag a game onto Favorites or a category in the sidebar. Use the game menu to create a new category or assign several categories to one game.
- **Profile** uses the first letter of your display name. Upload a PNG, JPEG or WebP and position it with the mouse or arrow keys. Removing it restores the initial.
- **Game details** shows installation data, playtime, activity, artwork, notes and available store information. Use Find metadata to review a proposed Steam match before saving.
- **Ctrl+K** searches games, categories, platforms, settings and actions. **Ctrl+,** opens settings. **Alt+Left** and **Alt+Right** move through navigation history.
- **Appearance** includes ten themes and a reduced motion option. The card entrance also follows the Windows motion preference.

## Game detection

| Source                                     | What Plumi can use                                                                                                                                       |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Steam                                      | Library folders, installed app manifests, cached artwork and public game descriptions. Play, install or request uninstall through Steam where available. |
| Epic Games                                 | Local installation manifests and the secondary installation list. Launch through the registered Epic protocol.                                           |
| Xbox / Microsoft Store                     | Registered Windows packages with a Microsoft game configuration. Launch through the application ID.                                                      |
| Riot Games                                 | Local install records, Riot Client associations and recognized game folders. Known titles can use the installed Riot Client.                             |
| Battle.net                                 | Blizzard installation records, build markers and recognized game executables.                                                                            |
| osu!                                       | Separate stable and lazer installations in known local directories, registered paths and configured folders.                                             |
| Ubisoft Connect                            | Installation records and folders. Registered numeric game IDs can launch through the Ubisoft client.                                                     |
| GOG, EA, Rockstar, Roblox and Amazon Games | Available installation records, game directories and local executable discovery, depending on the client.                                                |
| Other games                                | User-selected directories and manually added Windows executables.                                                                                        |

Coverage depends on the data a client exposes. Games owned only in a remote account may be absent. Some titles require the original client or a manually confirmed executable. Plumi never signs in to game platforms. Removing a game from the library leaves its files on disk. Use **Detect previously removed games** to restore excluded entries.

## Development

Target Windows 10 or 11 x64 with WebView2 Runtime, the MSVC C++ desktop build tools and Windows SDK, stable Rust with the MSVC toolchain, Node.js 24 and npm. The initial dependency restore requires internet access. The Rust package and its lockfile live at the repository root. The Tauri desktop adapter has its own manifest under the frontend and depends on the root package.

From the repository root in PowerShell run

```powershell
rustup component add rustfmt clippy
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
Set-Location src/frontend
npm.cmd install
npm.cmd run check
npm.cmd test
npm.cmd run desktop
```

### Build the single-file Windows preview

Follow the [Windows preview build guide](src/frontend/tools/windows/README.md) to compile the engine and interface, collect notices and package the EXE. It includes a smoke test for the packaged application. The preview and Tauri builds use separate data directories.

### Build the Tauri desktop installer

From `src/frontend` run

```powershell
npm.cmd run dist
```

The Tauri 2 build writes the Windows NSIS installer under `src/frontend/src-tauri/target/release/bundle/nsis/`. The Windows workflow builds an unsigned artifact. Publishing and Windows code signing are separate release steps. Signed updater bundles require an HTTPS feed, an updater public key and a private signing key held outside the repository. See [the release script](src/frontend/tools/windows/release.ps1).

### Source map

| Path                                             | Responsibility                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| `Cargo.toml` and `Cargo.lock`                    | Rust engine and integration host dependencies                             |
| `src/commands`, `src/models`, `src/database`     | Typed requests, local SQLite migrations and transactions                  |
| `src/platforms`, `src/processes`, `src/metadata` | Adapters, game process tracking, local cache and Steam lookups            |
| `src/frontend/src`                               | React, TypeScript, Zustand, Motion, Tailwind CSS, i18next and solid icons |
| `src/frontend/src-tauri`                         | Native Tauri shell, capabilities and Windows packaging                    |
| `src/frontend/tests`                             | Frontend behavior, localization and virtualization tests                  |
| `src/frontend/tools/windows`                     | CI, release scripts, WebView2 preview host and single-file packager       |

## Privacy

Plumi saves one profile per local Windows data directory. No launcher email, password, OAuth or cloud account is required. Games, play sessions, categories, preferences, metadata and notes stay on this PC. Profile pictures are cropped locally to 384 × 384 pixels. The original photo is never uploaded.

The preview saves data in `%LOCALAPPDATA%\app.plumi.preview`. The Tauri build uses `%LOCALAPPDATA%\app.plumi.launcher`. Settings → System opens the current data directory. Library exports are private files that may include paths and notes. Keep them out of Git.

For installed Steam games, Plumi can send app IDs to the Steam Store for text metadata, then request artwork and screenshots when a game is opened. Turn off automatic Steam details in Settings → Library to use local data. Manual title searches send the entered title to Steam. Store results depend on availability and can be incomplete. Custom edits are preserved across scans.

## License

Plumi is distributed under the [Plumi Source-Available License 1.0](LICENSE). Review its terms before redistributing or publishing binaries. Third-party libraries, trademarks and game artwork retain their respective rights. Plumi is independent of the game platforms it supports.

# [Report a bug](../../issues/new) · [Browse releases](../../releases)

<div align="center">
  <h1>
    <img src="assets/plumi.png" alt="Plumi" width="140" /><br />
    Plumi
  </h1>
  <p><i>All your games. One little universe.</i></p>

  <p>
    A modern, lightweight universal game launcher built with Rust.<br />
    Bring your games, platforms, and playtime together in one place.
  </p>

  <a href="../../releases/latest">
    <img src="https://img.shields.io/badge/Download-Plumi-87CEFA?style=for-the-badge&logo=windows&logoColor=white" alt="Download Plumi" />
  </a>

<br /><br />

<a href="../../releases"><img src="https://img.shields.io/github/v/release/USERNAME/plumi?style=flat-square&color=87CEFA&label=release" alt="Latest Release" /></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-PSAL%201.0-87CEFA?style=flat-square" alt="License" /></a>
<img src="https://img.shields.io/badge/built%20with-Rust-87CEFA?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
<img src="https://img.shields.io/badge/platform-Windows-87CEFA?style=flat-square" alt="Windows" />

<br /><br />

<a href="#about">About</a> ·
<a href="#features">Features</a> ·
<a href="#installation">Installation</a> ·
<a href="#development">Development</a> ·
<a href="#license">License</a>

</div>

---

## About

Gaming shouldn't mean juggling a dozen different launchers.

Plumi is a universal game launcher designed to bring your gaming
library together in a single, beautifully crafted desktop experience.

Built with Rust at its core, Plumi focuses on performance, simplicity,
personalization, and a seamless user experience without unnecessary
clutter.

One library. One launcher. More time to play.

## Features

Plumi is being designed around the following features:

| Feature          | Description                                                      |
| :--------------- | :--------------------------------------------------------------- |
| Unified Library  | Discover and organize games across multiple platforms.           |
| Game Detection   | Automatically discover supported games installed on your system. |
| Game Information | View artwork, descriptions, platform details, and more.          |
| Quick Launch     | Launch your favorite games directly from your library.           |
| Favorites        | Keep the games you love most within reach.                       |
| Collections      | Create custom categories to organize your library.               |
| Appearance       | Personalize your launcher with curated preset themes.            |
| Profiles         | Customize your identity with a username and profile picture.     |
| Startup Controls | Configure how Plumi behaves when your computer starts.           |
| Smooth Motion    | Enjoy polished transitions and fluid interface animations.       |
| Performance      | A lightweight desktop experience powered by Rust.                |

## Platforms

Plumi aims to bring together games from the following platforms:

<div align="center">

  <img src="https://img.shields.io/badge/Steam-171A21?style=for-the-badge&logo=steam&logoColor=white" alt="Steam" />
  <img src="https://img.shields.io/badge/Epic%20Games-202020?style=for-the-badge&logo=epicgames&logoColor=white" alt="Epic Games" />
  <img src="https://img.shields.io/badge/GOG-86328A?style=for-the-badge&logo=gogdotcom&logoColor=white" alt="GOG" />
  <img src="https://img.shields.io/badge/Xbox-107C10?style=for-the-badge&logo=xbox&logoColor=white" alt="Xbox" />
  <img src="https://img.shields.io/badge/Ubisoft-242424?style=for-the-badge&logo=ubisoft&logoColor=white" alt="Ubisoft" />
  <img src="https://img.shields.io/badge/EA-242424?style=for-the-badge&logo=ea&logoColor=white" alt="EA" />
  <img src="https://img.shields.io/badge/Battle.net-148EFF?style=for-the-badge&logo=battledotnet&logoColor=white" alt="Battle.net" />
  <img src="https://img.shields.io/badge/Rockstar-FCAF17?style=for-the-badge&logo=rockstargames&logoColor=black" alt="Rockstar Games" />

</div>

> Platform support is subject to development progress.
> Some games may require their original launcher to be installed.

## Installation

Download the latest available version of Plumi from the official
GitHub Releases page.

1. Visit the [latest release](../../releases/latest).
2. Download the appropriate Windows release.
3. Follow the installation instructions provided with the release.
4. Open Plumi and get started.

<div align="center">
  <a href="../../releases/latest">
    <img src="https://img.shields.io/badge/Get%20the%20latest%20release-87CEFA?style=for-the-badge&logo=github&logoColor=white" alt="Latest Release" />
  </a>
</div>

## Development

Plumi is source-available. Its source code is provided for
transparency, personal use, and community contributions.

### Prerequisites

- Rust and Cargo
- Git
- Windows development tools
- Additional dependencies required by the project

### Getting Started

Clone the repository:

```bash
git clone https://github.com/USERNAME/plumi.git
cd plumi
```

Refer to the project's build configuration and development
documentation for platform-specific build instructions.

## Contributing

Community feedback helps make Plumi better.

Contributions are welcome, including:

- Bug reports and fixes
- Performance improvements
- Feature suggestions
- Accessibility improvements
- Interface and usability feedback
- Documentation improvements

Before submitting a major change, please open an issue to discuss
your proposed implementation.

All contributions are subject to the terms outlined in the
[Plumi Source-Available License](LICENSE).

## Support

Encountered a bug or have an idea for Plumi?

- [Report a bug](../../issues/new)
- [Request a feature](../../issues/new)
- [View existing issues](../../issues)
- [Browse releases](../../releases)

## License

Plumi is distributed under the
[Plumi Source-Available License (PSAL 1.0)](LICENSE).

The source code is publicly available for transparency, personal
use, and community contributions. Unauthorized redistribution,
commercial exploitation, and rebranding are prohibited.

Third-party components remain subject to their respective licenses.

## Disclaimer

Plumi is an independent project and is not affiliated with,
endorsed by, or sponsored by Valve, Epic Games, Microsoft, GOG,
Ubisoft, Electronic Arts, Activision Blizzard, or Rockstar Games.

All third-party trademarks, game artwork, and platform identities
belong to their respective owners.

---

<div align="center">
  <img src="assets/plumi.png" alt="Plumi" width="48" />

  <br />

<b>Made for the love of gaming.</b>

<sub>Less launching. More playing.</sub>

<br /><br />

<sub>Copyright © 2026 Plumi. All rights reserved.</sub>

</div>
