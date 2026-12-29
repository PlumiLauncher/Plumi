use super::*;
use std::collections::BTreeMap;
pub fn root() -> PathBuf {
    let reg = windows_registry::CURRENT_USER
        .open(r"Software\Valve\Steam")
        .and_then(|k| k.get_string("SteamPath"))
        .ok();
    reg.filter(|s| local(s))
        .map(PathBuf::from)
        .unwrap_or_else(|| env("ProgramFiles(x86)").join("Steam"))
}
// Tokenize the text KeyValues format without interpreting arbitrary escape sequences.
fn pairs(text: &str) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    let mut iter = text.chars().peekable();
    let mut key = None;
    while let Some(c) = iter.next() {
        match c {
            '/' if iter.peek() == Some(&'/') => {
                for c in iter.by_ref() {
                    if c == '\n' {
                        break;
                    }
                }
            }
            '{' | '}' => key = None,
            '"' => {
                let mut s = String::new();
                while let Some(c) = iter.next() {
                    if c == '"' {
                        break;
                    }
                    if c == '\\' && matches!(iter.peek(), Some('\\' | '"')) {
                        s.push(iter.next().unwrap())
                    } else {
                        s.push(c)
                    }
                }
                if let Some(k) = key.take() {
                    out.insert(k, s);
                } else {
                    key = Some(s.to_ascii_lowercase())
                }
            }
            _ => {}
        }
    }
    out
}
fn libraries(root: &Path) -> Vec<PathBuf> {
    let mut paths = vec![root.to_owned()];
    if let Some(s) = bounded(&root.join("steamapps/libraryfolders.vdf"), 4_000_000) {
        for line in s.lines() {
            for (k, v) in pairs(line) {
                if (k == "path" || k.parse::<u32>().is_ok()) && local(&v) {
                    paths.push(PathBuf::from(v))
                }
            }
        }
    }
    paths
}
fn parse(p: &Path) -> Option<Game> {
    let text = bounded(p, 2_000_000)?;
    let a = pairs(&text);
    let app = a.get("appid")?;
    if !numeric(app)
        || p.file_stem()?.to_str()? != format!("appmanifest_{app}")
        || app == "228980"
        || a.get("stateflags")?.parse::<u32>().ok()? & 4 == 0
    {
        return None;
    }
    let base = p.parent()?.join("common");
    let dir = base.join(a.get("installdir")?);
    if !dir.is_dir() || !inside(&base, &dir) || dir == base {
        return None;
    }
    let mut game = Game::new("steam", app, a.get("name")?, &dir);
    game.size = a
        .get("sizeondisk")
        .and_then(|n| n.parse().ok())
        .unwrap_or(0);
    Some(game)
}
// Steam library descriptions can contain BBCode embeds. Keep the visible copy
// without storing media URLs or sending the text to a browser HTML parser.
fn description(v: &serde_json::Value) -> String {
    let raw = crate::metadata::plain(v);
    let mut rest = raw.as_str();
    let mut text = String::new();
    while let Some((before, after)) = rest.split_once('[') {
        text.push_str(before);
        let Some((tag, tail)) = after.split_once(']') else {
            rest = "";
            break;
        };
        let name = tag
            .split([' ', '=', '\t'])
            .next()
            .unwrap_or_default()
            .to_ascii_lowercase();
        rest = tail;
        match name.as_str() {
            "img" | "imgvid" | "video" | "previewyoutube" | "youtube" | "media" | "storewidget" => {
                let end = format!("[/{name}]");
                if let Some((_, after)) = rest.split_once(&end) {
                    rest = after;
                }
                text.push(' ');
            }
            "br" | "/p" | "/h1" | "/h2" | "/h3" | "/list" | "/li" | "/tr" => text.push('\n'),
            "*" | "li" => text.push_str("\n• "),
            _ => {}
        }
    }
    text.push_str(rest);
    text.lines()
        .map(|line| {
            line.split_whitespace()
                .filter(|s| {
                    !s.contains("://")
                        && !s.contains("STEAM_APP_IMAGE")
                        && !s.contains("STEAM_CLAN_IMAGE")
                })
                .collect::<Vec<_>>()
                .join(" ")
        })
        .filter(|line| !line.is_empty() && line != "•")
        .collect::<Vec<_>>()
        .join("\n\n")
}
// Steam's cached public game descriptions and credits also work offline. Only
// inspect files named for a numeric app ID already found in an installed manifest.
fn cached_fields(text: &str, info: &mut Info) {
    use crate::metadata::plain;
    use serde_json::Value;
    let Ok(Value::Array(fields)) = serde_json::from_str(text.trim_start_matches('\u{feff}')) else {
        return;
    };
    for item in fields {
        let data = &item[1]["data"];
        let companies = |key: &str| {
            data[key]
                .as_array()
                .into_iter()
                .flatten()
                .take(12)
                .map(|x| clean(&plain(&x["strName"]), 120))
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(", ")
        };
        match item[0].as_str() {
            Some("descriptions") => {
                let desc = description(&data["strFullDescription"]);
                let short = description(&data["strSnippet"]);
                let text = if desc.len() > short.len() {
                    desc
                } else {
                    short
                };
                if !text.is_empty() {
                    info.description = clean(&text, 6000);
                }
            }
            Some("associations") => {
                let dev = companies("rgDevelopers");
                let publisher = companies("rgPublishers");
                if !dev.is_empty() {
                    info.developer = dev
                }
                if !publisher.is_empty() {
                    info.publisher = publisher
                }
            }
            _ => {}
        }
    }
}
fn cache_roots(steam: &Path) -> Vec<PathBuf> {
    let base = steam.join("userdata");
    entries(&base)
        .filter(|dir| {
            dir.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(numeric)
        })
        .map(|dir| dir.join("config/librarycache"))
        .filter(|dir| dir.is_dir() && inside(&base, dir))
        .take(32)
        .collect()
}
pub fn scan(extra: &[PathBuf], cancel: &AtomicBool) -> Vec<Game> {
    let mut out = vec![];
    let mut roots = libraries(&root());
    roots.extend_from_slice(extra);
    for mut dir in roots {
        if dir.ends_with("common") {
            dir.pop();
        }
        if !dir.ends_with("steamapps") {
            dir.push("steamapps")
        }
        for p in entries(&dir) {
            if cancel.load(Ordering::Relaxed) {
                return out;
            }
            if p.extension().is_some_and(|s| s == "acf")
                && let Some(g) = parse(&p)
            {
                out.push(g)
            }
        }
    }
    let caches = cache_roots(&root());
    // The Windows uninstall key often has the publisher even without a store connection.
    for game in &mut out {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        let name = format!("{}.json", game.target);
        let newest = caches
            .iter()
            .filter_map(|cache| {
                let p = cache.join(&name);
                let date = p.metadata().ok()?.modified().ok()?;
                inside(cache, &p).then_some((date, p))
            })
            .max_by_key(|v| v.0);
        if let Some((_, file)) = newest
            && let Some(text) = bounded(&file, 4_000_000)
        {
            cached_fields(&text, &mut game.info);
        }
        if !game.info.publisher.is_empty() {
            continue;
        }
        for root in [
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
        ] {
            if let Ok(k) = LOCAL_MACHINE.open(format!(r"{root}\Steam App {}", game.target))
                && let Ok(v) = k.get_string("Publisher")
            {
                game.info.publisher = clean(&v, 160);
                break;
            }
        }
    }
    out
}
pub fn art(app: &str, role: &str) -> Option<PathBuf> {
    if !numeric(app) {
        return None;
    }
    let base = root().join("appcache/librarycache");
    let dir = base.join(app);
    let key = match role {
        "cover" => "library_600x900",
        "background" => "library_hero",
        "logo" => "logo",
        _ => return None,
    };
    let flat = base.join(format!("{app}_{key}.jpg"));
    if flat.is_file() {
        return Some(flat);
    }
    entries(&dir)
        .chain(
            entries(&dir)
                .filter(|p| p.is_dir())
                .flat_map(|p| entries(&p)),
        )
        .find(|p| {
            p.is_file()
                && p.file_stem().is_some_and(|s| {
                    let n = s.to_string_lossy();
                    n == key || (role == "cover" && n == "library_capsule")
                })
        })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn descriptions_drop_embeds_but_keep_paragraphs_and_link_labels() {
        let sample = serde_json::json!(
            r#"[p align="center"][imgvid webm="https://example.invalid/clip"][/imgvid][/p][p][b]A title[/b][/p][img]https://example.invalid/art[/img][p]Read [url=https://example.invalid]more[/url].[/p]"#
        );
        assert_eq!(description(&sample), "A title\n\nRead more.");
    }
    #[test]
    fn steam_library_metadata_only_reads_descriptions_and_credits() {
        let mut info = Info {
            title: "Original".into(),
            notes: "Personal".into(),
            ..Default::default()
        };
        cached_fields(
            r#"[["descriptions",{"data":{"strSnippet":"<b>Game</b> text"}}],["associations",{"data":{"rgDevelopers":[{"strName":"Studio"}]}}],["other",{"data":{"notes":"Changed"}}]]"#,
            &mut info,
        );
        assert_eq!(info.title, "Original");
        assert_eq!(info.developer, "Studio");
        assert_eq!(info.description, "Game text");
        assert_eq!(info.notes, "Personal");
        cached_fields("invalid", &mut info);
        assert_eq!(info.title, "Original");
    }
    #[test]
    fn steam_manifest_and_traversal() {
        let dir = std::env::temp_dir().join(nonce().unwrap());
        std::fs::create_dir_all(dir.join("common/Test")).unwrap();
        let file = dir.join("appmanifest_77.acf");
        let sample = r#""AppState" { "appid" "77" "name" "Test Ω" "installdir" "Test" "StateFlags" "4" "SizeOnDisk" "42" }"#;
        std::fs::write(&file, sample).unwrap();
        assert_eq!(parse(&file).unwrap().size, 42);
        std::fs::write(&file, sample.replace("\"Test\"", "\"..\"")).unwrap();
        assert!(parse(&file).is_none());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
