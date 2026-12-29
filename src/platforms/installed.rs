use super::*;
use std::collections::HashSet;

// Only installation records are used. Ignore uninstall commands, launch strings and login data.
pub fn registry(platform: &str) -> Vec<(PathBuf, String, String)> {
    let mut result = vec![];
    for hive in [LOCAL_MACHINE, CURRENT_USER] {
        for base in [
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
        ] {
            let Ok(k) = hive.open(base) else { continue };
            let Ok(keys) = k.keys() else { continue };
            for key in keys {
                let Ok(sub) = k.open(&key) else { continue };
                let read = |field: &str| sub.get_string(field).unwrap_or_default();
                let title = read("DisplayName");
                let company = read("Publisher").to_lowercase();
                let lower = title.to_lowercase();
                if lower.is_empty()
                    || lower.contains("redistributable")
                    || lower.contains("launcher")
                    || lower.contains("updater")
                    || key.starts_with("Steam App ")
                {
                    continue;
                }
                let enabled = match platform {
                    "battle" => company.contains("blizzard") && !lower.contains("battle.net"),
                    "riot" => {
                        company.contains("riot games")
                            && !lower.contains("client")
                            && !lower.contains("vanguard")
                    }
                    "gog" => {
                        key.to_lowercase().ends_with("_is1")
                            && company.contains("gog.com")
                            && !lower.contains("galaxy")
                    }
                    "ubisoft" => key.starts_with("Uplay Install "),
                    "rockstar" => {
                        company.contains("rockstar games") && !lower.contains("social club")
                    }
                    "ea" => {
                        company.contains("electronic arts")
                            && !["ea app", "origin", "ea desktop"].contains(&lower.as_str())
                    }
                    "osu" => matches!(lower.as_str(), "osu!" | "osu!lazer" | "osu! (lazer)"),
                    _ => false,
                };
                if !enabled {
                    continue;
                }
                let dir = read("InstallLocation").trim_matches('"').to_owned();
                if !local(&dir) || !Path::new(&dir).is_dir() || Path::new(&dir).parent().is_none() {
                    continue;
                }
                let icon = read("DisplayIcon");
                let exe = icon.trim_end_matches(",0").trim_matches('"').to_owned();
                result.push((PathBuf::from(dir), clean(&title, 160), exe));
            }
        }
    }
    result
}

pub fn osu(extra: &[PathBuf]) -> Vec<Game> {
    let base = env("LOCALAPPDATA");
    let mut roots = vec![
        base.join("osu!"),
        base.join("osulazer"),
        env("ProgramFiles(x86)").join("osu!"),
        env("ProgramFiles").join("osu!"),
    ];
    roots.extend([
        env("USERPROFILE").join(r"AppData\Local\osulazer"),
        env("USERPROFILE").join(r"AppData\Local\osu!"),
    ]);
    roots.extend(registry("osu").into_iter().map(|v| v.0));
    roots.extend_from_slice(extra);
    if let Ok(k) = windows_registry::CLASSES_ROOT.open(r"osu\shell\open\command")
        && let Ok(s) = k.get_string("")
        && let Some(path) = s.strip_prefix('"').and_then(|v| v.split('"').next())
        && local(path)
        && let Some(dir) = Path::new(path).parent()
    {
        roots.push(dir.to_owned());
    }
    let mut seen = HashSet::new();
    let mut found = vec![];
    for dir in roots {
        let folder = if dir.ends_with("current")
            && dir.parent().is_some_and(|p| p.join("osu!.exe").is_file())
        {
            dir.parent().unwrap().to_path_buf()
        } else {
            dir
        };
        let lazer = folder.join(r"current\osu!.exe").is_file() || folder.ends_with("osulazer");
        let Some(bin) = [folder.join("osu!.exe"), folder.join(r"current\osu!.exe")]
            .into_iter()
            .find(|p| p.is_file() && inside(&folder, p))
        else {
            continue;
        };
        let Ok(resolved) = exe(&bin.to_string_lossy()) else {
            continue;
        };
        if !seen.insert(resolved) {
            continue;
        }
        let mut g = Game::new(
            "osu",
            &id(&folder.to_string_lossy().to_lowercase()),
            if lazer { "osu! (lazer)" } else { "osu!" },
            &folder,
        );
        g.exe = bin.to_string_lossy().into_owned();
        g.info.genres = vec!["Rhythm".into()];
        g.info.developer = "ppy".into();
        g.info.credit = "osu! · Local installation".into();
        found.push(g);
    }
    found
}

pub fn ubisoft_product(dir: &Path) -> Option<(String, String)> {
    let root = LOCAL_MACHINE
        .open(r"SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs")
        .ok()?;
    let expected = dir.canonicalize().ok()?;
    for key in root.keys().ok()? {
        if !numeric(&key) {
            continue;
        }
        if let Ok(path) = root.open(&key).and_then(|k| k.get_string("InstallDir"))
            && local(&path)
            && Path::new(&path).canonicalize().is_ok_and(|p| p == expected)
        {
            let publisher=LOCAL_MACHINE.open(format!(r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Uplay Install {key}")).and_then(|k|k.get_string("Publisher")).unwrap_or_default();
            return Some((key, clean(&publisher, 160)));
        }
    }
    None
}
pub fn riot_paths() -> (Vec<PathBuf>, Vec<PathBuf>) {
    let dir = env("ProgramData").join("Riot Games");
    let mut clients = vec![PathBuf::from(
        r"C:\Riot Games\Riot Client\RiotClientServices.exe",
    )];
    let mut games = vec![];
    if let Some(v) = bounded(&dir.join("RiotClientInstalls.json"), 1_000_000)
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
    {
        if let Some(obj) = v["associated_client"].as_object() {
            for (root, client) in obj {
                if local(root) {
                    games.push(PathBuf::from(root))
                }
                if let Some(s) = client.as_str().filter(|s| local(s)) {
                    clients.push(s.into())
                }
            }
        }
        for k in ["rc_live", "rc_default"] {
            if let Some(s) = v[k].as_str().filter(|s| local(s)) {
                clients.push(s.into())
            }
        }
    }
    for item in entries(&dir.join("Metadata")).take(60) {
        let Some(name) = item.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if let Some(txt) = bounded(&item.join(format!("{name}.product_settings.yaml")), 250_000) {
            for value in txt
                .lines()
                .filter_map(|s| s.trim().strip_prefix("product_install_full_path:"))
            {
                let path = value.trim().trim_matches(['\'', '"']).replace(r"\\", r"\");
                if local(&path) {
                    games.push(path.into())
                }
            }
        }
    }
    clients.retain(|p| {
        p.file_name()
            .is_some_and(|n| n.eq_ignore_ascii_case("RiotClientServices.exe"))
    });
    games.retain(|p| p.is_dir());
    (clients, games)
}
pub fn riot_client() -> Option<PathBuf> {
    riot_paths()
        .0
        .into_iter()
        .find(|v| exe(&v.to_string_lossy()).is_ok())
}
pub fn riot_product(dir: &Path) -> Option<(&'static str, &'static str)> {
    let text = dir.to_string_lossy().to_lowercase();
    [
        ("valorant", "VALORANT", "valorant"),
        (
            "league of legends",
            "League of Legends",
            "league_of_legends",
        ),
        ("legends of runeterra", "Legends of Runeterra", "bacon"),
        ("2xko", "2XKO", "lion"),
    ]
    .into_iter()
    .find_map(|(key, title, product)| {
        text.split(['\\', '/'])
            .any(|s| s == key)
            .then_some((title, product))
    })
}
pub fn enrich(g: &mut Game) {
    let dir = Path::new(&g.folder);
    match g.platform.as_str() {
        "riot" => {
            g.info.publisher = "Riot Games".into();
            if let Some((title, product)) = riot_product(dir) {
                g.info.title = title.into();
                if let Some(client) = riot_client() {
                    g.exe = client.to_string_lossy().into_owned();
                    g.args = vec![
                        format!("--launch-product={product}"),
                        "--launch-patchline=live".into(),
                    ];
                }
            }
        }
        "battle" => {
            let options = [
                (r"_retail_\Wow.exe", "World of Warcraft"),
                (r"_classic_\WowClassic.exe", "World of Warcraft Classic"),
                (
                    r"_classic_era_\WowClassic.exe",
                    "World of Warcraft Classic Era",
                ),
                (r"_retail_\Overwatch.exe", "Overwatch"),
                ("Hearthstone.exe", "Hearthstone"),
                ("Diablo IV.exe", "Diablo IV"),
                ("Diablo III.exe", "Diablo III"),
                ("D2R.exe", "Diablo II Resurrected"),
                ("StarCraft II.exe", "StarCraft II"),
                ("HeroesOfTheStorm.exe", "Heroes of the Storm"),
                ("Warcraft III Launcher.exe", "Warcraft III"),
            ];
            if let Some((path, title)) = options
                .into_iter()
                .find(|(path, _)| dir.join(path).is_file() && inside(dir, &dir.join(path)))
            {
                g.info.title = title.into();
                g.info.publisher = "Blizzard Entertainment".into();
                if let Some(launcher) = entries(dir).find(|p| {
                    p.file_name()
                        .is_some_and(|n| n.to_string_lossy().ends_with(" Launcher.exe"))
                        && inside(dir, p)
                }) {
                    g.exe = launcher.to_string_lossy().into_owned()
                } else {
                    g.exe = dir.join(path).to_string_lossy().into_owned()
                }
            }
        }
        _ => {}
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn recognizes_only_known_riot_products() {
        assert_eq!(
            riot_product(Path::new(r"D:\Riot Games\VALORANT\live")),
            Some(("VALORANT", "valorant"))
        );
        assert!(riot_product(Path::new(r"D:\Riot Games\Riot Client.old")).is_none());
    }
    #[test]
    fn lazer_and_stable_are_distinct() {
        let dir = std::env::temp_dir().join(nonce().unwrap());
        let stable = dir.join("osu!");
        let lazer = dir.join("osulazer");
        for p in [&stable, &lazer.join("current")] {
            std::fs::create_dir_all(p).unwrap();
            std::fs::write(p.join("osu!.exe"), []).unwrap();
        }
        let games = osu(&[stable, lazer])
            .into_iter()
            .filter(|g| Path::new(&g.folder).starts_with(&dir))
            .collect::<Vec<_>>();
        assert_eq!(games.len(), 2);
        assert_ne!(games[0].id, games[1].id);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
