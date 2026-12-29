mod epic;
mod installed;
pub mod steam;
mod xbox;
use crate::{Result, models::*, utils::*};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};
use windows_registry::{CURRENT_USER, LOCAL_MACHINE};

pub trait Adapter {
    fn detect(&self) -> Platform;
    fn discover(&self, extra: &[PathBuf], cancel: &AtomicBool) -> Vec<Game>;
    fn request(&self, game: &Game, action: &str) -> Result<String>;
    fn owned(&self) -> Option<Vec<Game>> {
        None
    }
    fn artwork(&self, game: &Game, role: &str) -> Option<PathBuf>;
    fn refresh(&self, extra: &[PathBuf], cancel: &AtomicBool) -> (Platform, Vec<Game>) {
        let mut p = self.detect();
        let games = self.discover(extra, cancel);
        p.count = games.len();
        p.detected |= !games.is_empty();
        (p, games)
    }
}
pub struct Provider<'a>(pub &'a str);
fn protocol(name: &str) -> bool {
    windows_registry::CLASSES_ROOT
        .open(name)
        .is_ok_and(|k| k.get_value("URL Protocol").is_ok())
}
fn locations(platform: &str) -> Vec<PathBuf> {
    let x = env("ProgramFiles(x86)");
    let p = env("ProgramFiles");
    let l = env("LOCALAPPDATA");
    match platform {
        "steam" => vec![steam::root().join("steam.exe")],
        "epic" => vec![
            x.join(r"Epic Games\Launcher\Portal\Binaries\Win64\EpicGamesLauncher.exe"),
            x.join(r"Epic Games\Launcher\Portal\Binaries\Win32\EpicGamesLauncher.exe"),
        ],
        "gog" => vec![x.join(r"GOG Galaxy\GalaxyClient.exe")],
        "ubisoft" => vec![x.join(r"Ubisoft\Ubisoft Game Launcher\UbisoftConnect.exe")],
        "ea" => vec![p.join(r"Electronic Arts\EA Desktop\EA Desktop\EADesktop.exe")],
        "battle" => vec![
            x.join(r"Battle.net\Battle.net Launcher.exe"),
            x.join(r"Battle.net\Battle.net.exe"),
        ],
        "rockstar" => vec![p.join(r"Rockstar Games\Launcher\Launcher.exe")],
        "riot" => installed::riot_paths().0,
        "amazon" => vec![l.join(r"Amazon Games\App\Amazon Games.exe")],
        "roblox" => entries(&l.join(r"Roblox\Versions"))
            .chain(entries(
                &env("USERPROFILE").join(r"AppData\Local\Roblox\Versions"),
            ))
            .map(|v| v.join("RobloxPlayerBeta.exe"))
            .collect(),
        _ => vec![],
    }
}
fn roots(platform: &str) -> Vec<PathBuf> {
    let x = env("ProgramFiles(x86)");
    let p = env("ProgramFiles");
    match platform {
        "gog" => vec![x.join(r"GOG Galaxy\Games"), PathBuf::from(r"C:\GOG Games")],
        "ubisoft" => vec![x.join(r"Ubisoft\Ubisoft Game Launcher\games")],
        "ea" => vec![p.join("EA Games"), x.join("Origin Games")],
        "battle" => vec![x, p, PathBuf::from(r"C:\Games")],
        "rockstar" => vec![p.join("Rockstar Games")],
        "riot" => vec![PathBuf::from(r"C:\Riot Games")],
        "amazon" => vec![
            env("USERPROFILE").join(r"Games\Amazon Games"),
            p.join(r"Amazon Games\Library"),
            PathBuf::from(r"C:\Amazon Games\Library"),
        ],
        _ => vec![],
    }
}
fn registry_games(platform: &str) -> Vec<(PathBuf, String, String)> {
    let path = match platform {
        "gog" => r"SOFTWARE\WOW6432Node\GOG.com\Games",
        "ubisoft" => r"SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs",
        "ea" => r"SOFTWARE\WOW6432Node\EA Games",
        _ => return vec![],
    };
    let mut found = vec![];
    for hive in [LOCAL_MACHINE, CURRENT_USER] {
        if let Ok(k) = hive.open(path)
            && let Ok(keys) = k.keys()
        {
            for key in keys {
                if let Ok(sub) = k.open(key)
                    && let Some(dir) = ["path", "InstallDir", "Install Dir"]
                        .iter()
                        .find_map(|n| sub.get_string(n).ok().filter(|s| local(s)))
                {
                    found.push((
                        dir.into(),
                        sub.get_string("gameName").unwrap_or_default(),
                        sub.get_string("exe").unwrap_or_default(),
                    ));
                }
            }
        }
    }
    found
}
fn candidates(platform: &str, extra: &[PathBuf], cancel: &AtomicBool) -> Vec<Game> {
    let mut dirs = registry_games(platform);
    if matches!(
        platform,
        "riot" | "battle" | "ea" | "gog" | "ubisoft" | "rockstar"
    ) {
        dirs.extend(installed::registry(platform));
    }
    if platform == "riot" {
        dirs.extend(
            installed::riot_paths()
                .1
                .into_iter()
                .map(|dir| (dir, String::new(), String::new())),
        );
    }
    let mut out = vec![];
    if platform == "roblox"
        && let Some(bin) = locations(platform)
            .into_iter()
            .filter(|p| p.is_file())
            .max_by_key(|p| p.metadata().and_then(|m| m.modified()).ok())
    {
        let mut g = Game::new(platform, "player", "Roblox", bin.parent().unwrap());
        g.exe = bin.to_string_lossy().into_owned();
        out.push(g)
    }
    for root in roots(platform).into_iter().chain(extra.iter().cloned()) {
        for dir in entries(&root).take(2000) {
            if cancel.load(Ordering::Relaxed) {
                return out;
            }
            if !dir.is_dir() || !inside(&root, &dir) {
                continue;
            }
            let name = dir.file_name().unwrap_or_default().to_string_lossy();
            if name.to_lowercase().starts_with("riot client")
                || matches!(
                    name.as_ref(),
                    "Launcher"
                        | "Social Club"
                        | "Riot Client"
                        | "App"
                        | "DirectX"
                        | "__Installer"
                        | "Battle.net"
                )
            {
                continue;
            }
            if platform == "battle" && !extra.contains(&root) && !dir.join(".build.info").is_file()
            {
                continue;
            }
            dirs.push((dir, String::new(), String::new()))
        }
    }
    for root in extra {
        if platform == "other" {
            for p in entries(root).filter(|p| {
                p.is_file() && p.extension().is_some_and(|s| s.eq_ignore_ascii_case("exe"))
            }) {
                let name = p
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_lowercase();
                if [
                    "setup",
                    "unins",
                    "update",
                    "redist",
                    "crash",
                    "helper",
                    "report",
                    "install",
                    "anti-cheat",
                    "anticheat",
                ]
                .iter()
                .any(|s| name.contains(s))
                {
                    continue;
                }
                dirs.push((
                    root.clone(),
                    p.file_stem()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .into_owned(),
                    p.to_string_lossy().into_owned(),
                ))
            }
        }
    }
    let mut seen = std::collections::HashSet::new();
    for (mut dir, title, mut bin) in dirs {
        if platform == "riot"
            && dir.ends_with("live")
            && let Some(parent) = dir.parent()
            && installed::riot_product(parent).is_some()
        {
            dir = parent.to_owned()
        }
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        if !dir.is_dir() || !local(&dir.to_string_lossy()) {
            continue;
        }
        let mut name = if title.is_empty() {
            dir.file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .to_string()
        } else {
            title
        };
        if platform == "gog"
            && let Some(data) = entries(&dir)
                .find(|p| {
                    p.extension().is_some_and(|s| s == "info")
                        && p.file_name()
                            .unwrap_or_default()
                            .to_string_lossy()
                            .starts_with("goggame-")
                })
                .and_then(|p| bounded(&p, 1_000_000))
                .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        {
            if let Some(n) = data["name"].as_str() {
                name = n.to_owned()
            }
            if let Some(p) = data["playTasks"]
                .as_array()
                .and_then(|a| a.iter().find(|v| v["isPrimary"] == true))
                .and_then(|v| v["path"].as_str())
            {
                bin = dir.join(p).to_string_lossy().into_owned()
            }
        }
        if !inside(&dir, Path::new(&bin)) || exe(&bin).is_err() {
            bin.clear()
        }
        if bin.is_empty() {
            let binaries = entries(&dir)
                .filter(|p| {
                    p.extension().is_some_and(|s| s.eq_ignore_ascii_case("exe")) && inside(&dir, p)
                })
                .filter(|p| {
                    let lower = p
                        .file_name()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_lowercase();
                    ![
                        "unins",
                        "setup",
                        "crash",
                        "redist",
                        "update",
                        "helper",
                        "install",
                        "report",
                        "anticheat",
                    ]
                    .iter()
                    .any(|s| lower.contains(s))
                })
                .collect::<Vec<_>>();
            if binaries.len() == 1 {
                bin = binaries[0].to_string_lossy().into_owned()
            }
            if binaries.is_empty()
                && !entries(&dir).any(|p| {
                    p.ends_with(".build.info")
                        || p.ends_with("Binaries")
                        || p.ends_with("__Installer")
                        || p.ends_with("Game")
                        || p.ends_with("live")
                        || p.ends_with("bin")
                })
            {
                continue;
            }
        }
        if platform == "riot"
            && installed::riot_product(&dir).is_none()
            && (name.to_lowercase().contains("riot client")
                || name.to_lowercase().contains("vanguard"))
        {
            continue;
        }
        let key = if platform == "other" && !bin.is_empty() {
            bin.clone()
        } else {
            dir.to_string_lossy().into_owned()
        }
        .to_lowercase();
        let unique = key.replace('/', r"\").trim_end_matches('\\').to_owned();
        if !seen.insert(unique) {
            continue;
        }
        let mut game = Game::new(platform, &id(&key), &name, &dir);
        game.exe = bin;
        installed::enrich(&mut game);
        if platform == "ubisoft"
            && protocol("uplay")
            && let Some((product, publisher)) = installed::ubisoft_product(&dir)
        {
            game.target = product;
            game.info.publisher = publisher;
        }
        out.push(game)
    }
    out
}
impl Adapter for Provider<'_> {
    fn detect(&self) -> Platform {
        let client = locations(self.0).into_iter().find(|p| p.is_file());
        let scheme = match self.0 {
            "steam" => "steam",
            "epic" => "com.epicgames.launcher",
            "xbox" => "xbox",
            "ubisoft" => "uplay",
            _ => "",
        };
        let uri = !scheme.is_empty() && protocol(scheme);
        let path = client
            .as_ref()
            .and_then(|p| p.parent())
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default();
        Platform {
            id: self.0.into(),
            detected: client.is_some() || uri,
            can_open: client.is_some() || uri,
            can_install: self.0 == "steam" && uri,
            path,
            client: client
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default(),
            count: 0,
            method: match self.0 {
                "steam" | "epic" => "manifest",
                "xbox" => "package",
                "other" => "manual",
                _ => "local",
            }
            .into(),
        }
    }
    fn discover(&self, extra: &[PathBuf], cancel: &AtomicBool) -> Vec<Game> {
        match self.0 {
            "steam" => steam::scan(extra, cancel),
            "osu" => installed::osu(extra),
            "epic" => epic::scan(extra, cancel),
            "xbox" => xbox::scan(),
            _ => candidates(self.0, extra, cancel),
        }
    }
    fn request(&self, g: &Game, action: &str) -> Result<String> {
        if g.source != self.0 {
            return Err("Source mismatch".into());
        }
        match (self.0, action) {
            ("steam", "run" | "install" | "uninstall") if numeric(&g.target) => {
                Ok(format!("steam://{action}/{}", g.target))
            }
            ("ubisoft", "run") if numeric(&g.target) => {
                Ok(format!("uplay://launch/{}/0", g.target))
            }
            ("epic", "run") if safe_key(&g.target) => Ok(format!(
                "com.epicgames.launcher://apps/{}?action=launch&silent=true",
                g.target
            )),
            ("xbox", "run")
                if g.target
                    .split_once('!')
                    .is_some_and(|(a, b)| safe_key(a) && safe_key(b)) =>
            {
                Ok(format!(r"shell:AppsFolder\{}", g.target))
            }
            _ => Err("This action is not supported by the platform".into()),
        }
    }
    fn artwork(&self, game: &Game, role: &str) -> Option<PathBuf> {
        if self.0 == "steam" {
            steam::art(&game.target, role)
        } else {
            None
        }
    }
}
pub fn scan(
    only: Option<&str>,
    dirs: &[Directory],
    cancel: &AtomicBool,
) -> Result<(Vec<Platform>, Vec<Game>)> {
    let mut platforms = vec![];
    let mut games = BTreeMap::new();
    for name in PLATFORMS {
        if only.is_some_and(|p| p != name) {
            continue;
        }
        let paths = dirs
            .iter()
            .filter(|d| d.platform == name)
            .map(|d| PathBuf::from(&d.path))
            .collect::<Vec<_>>();
        let (mut platform, list) = Provider(name).refresh(&paths, cancel);
        if cancel.load(Ordering::Relaxed) {
            return Err("Scan cancelled".into());
        }
        let before = games.len();
        for game in list {
            if !game.info.title.is_empty() {
                games.insert(game.id.clone(), game);
            }
        }
        platform.count = games.len() - before;
        platforms.push(platform)
    }
    Ok((platforms, games.into_values().collect()))
}
