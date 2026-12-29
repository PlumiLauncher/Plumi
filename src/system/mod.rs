use crate::{
    Result,
    models::PLATFORMS,
    platforms::{Adapter, Provider},
    utils::*,
};
use std::{
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
    ptr::null,
};
use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
pub fn wide(v: &str) -> Vec<u16> {
    v.encode_utf16().chain(Some(0)).collect()
}
fn ps(script: &'static str) -> Command {
    let mut c =
        Command::new(env("SystemRoot").join(r"System32\WindowsPowerShell\v1.0\powershell.exe"));
    c.creation_flags(0x08000000)
        .args(["-NoProfile", "-NonInteractive", "-Command", script]);
    c
}
pub fn powershell(script: &'static str) -> Result<String> {
    let out = ps(script).output().map_err(err)?;
    if !out.status.success() {
        return Err("Windows package query failed".into());
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}
pub fn shortcut(game: &crate::models::Game) -> Result<()> {
    let title = game
        .info
        .title
        .chars()
        .filter(|c| !r#"\/:*?"<>|"#.contains(*c) && !c.is_control())
        .take(90)
        .collect::<String>();
    if title.trim().is_empty()
        || !game
            .id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-!:".contains(&c))
    {
        return Err("Invalid shortcut name".into());
    }
    let mut cmd = ps(r#"$ErrorActionPreference='Stop'
 $shell=New-Object -ComObject WScript.Shell
 $dest=Join-Path ([Environment]::GetFolderPath('Desktop')) ($env:PLUMI_TITLE+'.lnk')
 if(Test-Path -LiteralPath $dest){exit 2}
 $link=$shell.CreateShortcut($dest)
 $link.TargetPath=$env:PLUMI_PATH
 $link.Arguments='--game='+$env:PLUMI_GAME
 $link.Save()"#);
    let mut app = std::env::current_exe().map_err(err)?;
    if app
        .file_name()
        .is_some_and(|n| n.eq_ignore_ascii_case("host.exe"))
    {
        app.set_file_name("Plumi.exe");
        if !app.is_file() {
            return Err("Preview launcher is missing".into());
        }
    }
    let status = cmd
        .env("PLUMI_TITLE", title)
        .env("PLUMI_GAME", &game.id)
        .env("PLUMI_PATH", app)
        .status()
        .map_err(err)?;
    if status.success() {
        Ok(())
    } else {
        Err("Could not create the shortcut. Check for an existing shortcut.".into())
    }
}
pub(crate) fn open(value: &str) -> Result<()> {
    let target = wide(value);
    let result = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            wide("open").as_ptr(),
            target.as_ptr(),
            null(),
            null(),
            SW_SHOWNORMAL,
        )
    } as isize;
    if result <= 32 {
        return Err("Windows could not open this item. Check the platform installation.".into());
    }
    Ok(())
}
pub fn folder(path: &Path) -> Result<()> {
    if !path.is_dir() || !local(&path.to_string_lossy()) {
        return Err("Local directory not found".into());
    }
    open(&path.to_string_lossy())
}
pub fn client(name: &str) -> Result<()> {
    if !PLATFORMS.contains(&name) {
        return Err("Unknown platform".into());
    }
    let p = Provider(name).detect();
    if !p.can_open {
        return Err("Client unavailable".into());
    }
    if !p.client.is_empty() {
        Command::new(exe(&p.client)?).spawn().map_err(err)?;
        return Ok(());
    }
    open(match name {
        "steam" => "steam://open/library",
        "epic" => "com.epicgames.launcher://library",
        "xbox" => "xbox:",
        "ubisoft" => "uplay://open",
        _ => return Err("No registered client".into()),
    })
}
pub fn confirm(title: &str, detail: &str) -> bool {
    rfd::MessageDialog::new()
        .set_title(title)
        .set_description(detail)
        .set_buttons(rfd::MessageButtons::OkCancel)
        .show()
        == rfd::MessageDialogResult::Ok
}
pub fn pick(kind: &str) -> Result<Option<PathBuf>> {
    let dialog = rfd::FileDialog::new();
    Ok(match kind {
        "exe" => dialog.add_filter("Applications", &["exe"]).pick_file(),
        "folder" => dialog.pick_folder(),
        "image" => dialog
            .add_filter("Artwork", &["png", "webp", "jpg", "jpeg"])
            .pick_file(),
        _ => return Err("Unsupported file type".into()),
    })
}
