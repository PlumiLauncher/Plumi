use super::*;
pub fn root() -> PathBuf {
    env("ProgramData").join(r"Epic\EpicGamesLauncher\Data\Manifests")
}
fn parse(s: &str) -> Option<Game> {
    let v: serde_json::Value = serde_json::from_str(s.trim_start_matches('\u{feff}')).ok()?;
    let key = v["AppName"].as_str()?;
    if !safe_key(key) || v["bIsIncompleteInstall"] == true || v["bIsApplication"] == false {
        return None;
    }
    let path = v["InstallLocation"].as_str()?;
    if !local(path) {
        return None;
    }
    let dir = Path::new(path);
    let file = dir.join(v["LaunchExecutable"].as_str()?);
    if exe(&file.to_string_lossy()).is_err() || !inside(dir, &file) {
        return None;
    }
    let mut g = Game::new("epic", key, v["DisplayName"].as_str()?, dir);
    g.exe = file.to_string_lossy().into_owned();
    g.size = v["InstallSize"]
        .as_u64()
        .or_else(|| v["InstallSize"].as_str()?.parse().ok())
        .unwrap_or_default();
    g.info.publisher = clean(v["Publisher"].as_str().unwrap_or_default(), 160);
    g.info.developer = clean(v["Developer"].as_str().unwrap_or_default(), 160);
    g.info.description = clean(v["Description"].as_str().unwrap_or_default(), 4096);
    Some(g)
}
fn list(data: &str) -> Vec<Game> {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(data.trim_start_matches('\u{feff}'))
    else {
        return vec![];
    };
    value["InstallationList"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|v| {
            let key = v["AppName"].as_str()?;
            let path = v["InstallLocation"].as_str()?;
            if !safe_key(key)
                || !local(path)
                || !Path::new(path).is_dir()
                || key.starts_with("UE_")
                || key.starts_with("EGL")
                || key.starts_with("UnrealEngine")
            {
                return None;
            }
            let dir = Path::new(path);
            let title = v["DisplayName"]
                .as_str()
                .or_else(|| dir.file_name()?.to_str())?;
            Some(Game::new("epic", key, title, dir))
        })
        .collect()
}
pub fn scan(extra: &[PathBuf], cancel: &AtomicBool) -> Vec<Game> {
    let mut out = BTreeMap::new();
    for path in
        std::iter::once(env("ProgramData").join(r"Epic\UnrealEngineLauncher\LauncherInstalled.dat"))
            .chain(extra.iter().map(|v| v.join("LauncherInstalled.dat")))
    {
        if let Some(data) = bounded(&path, 4_000_000) {
            for game in list(&data) {
                out.insert(game.id.clone(), game);
            }
        }
    }
    for p in std::iter::once(root())
        .chain(extra.iter().cloned())
        .flat_map(|p| entries(&p))
    {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        if p.extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("item"))
            && let Some(game) = bounded(&p, 4_000_000).and_then(|s| parse(&s))
        {
            out.insert(game.id.clone(), game);
        }
    }
    out.into_values().collect()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn alternate_inventory_filters_uninstalled_and_unsafe_entries() {
        let path = std::env::current_exe().unwrap();
        let rows = serde_json::json!({"InstallationList":[
            {"AppName":"Game42","InstallLocation":path.parent().unwrap()},
            {"AppName":"bad?target","InstallLocation":path.parent().unwrap()},
            {"AppName":"Missing","InstallLocation":path.join("missing")}
        ]});
        let result = list(&rows.to_string());
        assert_eq!(result.len(), 1);
        assert_eq!(result[0].id, "epic:Game42");
    }
    #[test]
    fn epic_rejects_injected_target() {
        let bin = std::env::current_exe().unwrap();
        let mut item = serde_json::json!({"AppName":"A12","DisplayName":"Sample","InstallLocation":bin.parent().unwrap(),"LaunchExecutable":bin.file_name().unwrap().to_str().unwrap()});
        assert!(parse(&item.to_string()).is_some());
        item["AppName"] = "evil?action=install".into();
        assert!(parse(&item.to_string()).is_none());
    }
}
