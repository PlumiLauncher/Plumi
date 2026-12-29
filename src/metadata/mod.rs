use crate::{
    Result,
    database::Db,
    models::Game,
    models::Info,
    platforms::{Adapter, Provider, steam},
    utils::*,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use reqwest::Client;
use serde_json::{Value, json};
use std::{fs, path::Path, time::Duration};
use url::Url;
pub fn client() -> Result<Client> {
    Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(18))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("PlumiDesktop/0.2")
        .build()
        .map_err(err)
}
pub fn format(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if bytes.starts_with(&[255, 216, 255]) {
        Some("jpeg")
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some("webp")
    } else {
        None
    }
}
fn put(root: &Path, key: &str, b: &[u8], custom: bool) -> Result<String> {
    if b.len() > 12_000_000 || format(b).is_none() {
        return Err("Choose a PNG, JPEG or WebP under 12 MB".into());
    }
    let name = id(key);
    let dir = if custom { "custom" } else { "cache" };
    let file = root.join(dir).join(&name);
    if !file.exists() {
        fs::write(&file, b).map_err(err)?
    }
    let db = Db::open(&root.join("library.db"))?;
    db.run(
        "INSERT OR REPLACE INTO artwork_cache VALUES(?,?,?)",
        &[&name, dir, &now().to_string()],
    )?;
    Ok(name)
}
pub fn user_art(root: &Path, p: &Path) -> Result<String> {
    if !p.is_file() || p.metadata().map_err(err)?.len() > 12_000_000 {
        return Err("Image too large".into());
    }
    put(root, &nonce()?, &fs::read(p).map_err(err)?, true)
}
fn load(path: &Path) -> Result<Value> {
    if !path.is_file() || path.metadata().map_err(err)?.len() > 12_000_000 {
        return Err("Artwork unavailable".into());
    }
    let b = fs::read(path).map_err(err)?;
    let mime = format(&b).ok_or("Invalid image")?;
    Ok(json!(format!(
        "data:image/{mime};base64,{}",
        STANDARD.encode(&b)
    )))
}
// Only a square canvas export enters the launcher. The source stays with its owner.
pub fn avatar(root: &Path, data: &str) -> Result<String> {
    if data.len() > 850_000 {
        return Err("Avatar image too large".into());
    }
    let bytes = STANDARD.decode(data).map_err(|_| "Invalid avatar data")?;
    if format(&bytes) != Some("png")
        || bytes.get(8..24) != Some(b"\x00\x00\x00\x0dIHDR\x00\x00\x01\x80\x00\x00\x01\x80")
        || !bytes.ends_with(b"IEND\xaeB\x60\x82")
    {
        return Err("Invalid avatar image".into());
    }
    let name = id(&nonce()?);
    let dir = root.join("avatars");
    if !inside(root, &dir) {
        return Err("Invalid avatar directory".into());
    }
    let mut file = fs::File::create_new(dir.join(&name)).map_err(err)?;
    std::io::Write::write_all(&mut file, &bytes).map_err(err)?;
    Ok(name)
}
pub fn forget_avatar(root: &Path, key: &str) {
    if key.len() == 64 && key.bytes().all(|b| b.is_ascii_hexdigit()) {
        let dir = root.join("avatars");
        let file = dir.join(key);
        if inside(root, &dir) && inside(&dir, &file) {
            let _ = fs::remove_file(file);
        }
    }
}
pub fn art(root: &Path, key: &str) -> Result<Value> {
    if let Some((app, role)) = key.strip_prefix("steam/").and_then(|s| s.split_once('/')) {
        let g = Game {
            target: app.into(),
            ..Game::default()
        };
        let p = Provider("steam")
            .artwork(&g, role)
            .ok_or("Artwork unavailable")?;
        if !inside(&steam::root().join("appcache/librarycache"), &p) {
            return Err("Invalid cache location".into());
        }
        return load(&p);
    }
    if key.len() != 64 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Invalid artwork ID".into());
    }
    for dir in ["avatars", "custom", "cache"] {
        let p = root.join(dir).join(key);
        if p.exists() && inside(&root.join(dir), &p) {
            return load(&p);
        }
    }
    Err("No artwork".into())
}
pub trait MetadataProvider {
    fn search_url(&self, title: &str) -> Result<Url>;
    fn details_url(&self, appid: u32) -> Result<Url>;
}
pub struct SteamStore;
impl MetadataProvider for SteamStore {
    fn search_url(&self, title: &str) -> Result<Url> {
        Url::parse_with_params(
            "https://store.steampowered.com/api/storesearch/",
            &[("term", title), ("l", "english"), ("cc", "US")],
        )
        .map_err(err)
    }
    fn details_url(&self, appid: u32) -> Result<Url> {
        Url::parse(&format!(
            "https://store.steampowered.com/api/appdetails?appids={appid}&l=english"
        ))
        .map_err(err)
    }
}
async fn fetch(client: &Client, url: Url, max: usize) -> Result<Vec<u8>> {
    let mut r = client
        .get(url)
        .send()
        .await
        .map_err(|_| "Store unavailable. Check your connection.")?
        .error_for_status()
        .map_err(|_| "The provider declined the request")?;
    let mut bytes = vec![];
    while let Some(data) = r.chunk().await.map_err(err)? {
        if bytes.len() + data.len() > max {
            return Err("Response too large".into());
        }
        bytes.extend_from_slice(&data)
    }
    Ok(bytes)
}
async fn cached(root: &Path, c: &Client, url: Url) -> Result<Value> {
    let key = id(url.as_str());
    let old = Db::open(&root.join("library.db"))?
        .rows(
            "SELECT value,updated FROM metadata_cache WHERE id=?",
            &[&key],
        )?
        .pop();
    let stale = old
        .as_ref()
        .and_then(|r| serde_json::from_str::<Value>(&r[0]).ok());
    if old.is_some_and(|r| now().saturating_sub(r[1].parse().unwrap_or(0)) < 86400)
        && let Some(v) = &stale
    {
        return Ok(v.clone());
    }
    let b = match fetch(c, url, 3_000_000).await {
        Ok(b) => b,
        Err(e) => return stale.ok_or(e),
    };
    let data: Value = serde_json::from_slice(&b).map_err(err)?;
    Db::open(&root.join("library.db"))?.run(
        "INSERT OR REPLACE INTO metadata_cache VALUES(?,?,?)",
        &[&key, &data.to_string(), &now().to_string()],
    )?;
    Ok(data)
}
pub async fn lookup(root: &Path, c: &Client, name: &str) -> Result<Value> {
    let title = clean(name, 120);
    if title.len() < 2 {
        return Err("Enter a game title".into());
    }
    let data = cached(root, c, SteamStore.search_url(&title)?).await?;
    Ok(Value::Array(
        data["items"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|v| v["type"] == "app")
            .take(10)
            .filter_map(|v| {
                Some(json!({"appid":v["id"].as_u64()?,"name":clean(v["name"].as_str()?,150)}))
            })
            .collect(),
    ))
}
use crate::services::transfers::Queue;
async fn download(root: &Path, c: &Client, s: &str, q: &Queue) -> String {
    if q.ready().await.is_err() {
        return String::new();
    }
    let Ok(url) = Url::parse(s) else {
        return String::new();
    };
    if url.scheme() != "https"
        || !url.host_str().is_some_and(|h| {
            [".steamstatic.com", ".akamaihd.net", ".steamcontent.com"]
                .iter()
                .any(|domain| h.ends_with(domain))
        })
    {
        return String::new();
    }
    if root.join("cache").join(id(s)).exists() {
        return id(s);
    }
    let Ok(response) = c.get(url).send().await else {
        return String::new();
    };
    if !response.status().is_success() {
        return String::new();
    }
    let mut response = response;
    let mut data = Vec::new();
    loop {
        match response.chunk().await {
            Ok(Some(chunk)) if data.len() + chunk.len() <= 12_000_000 => {
                if q.charge(chunk.len() as u64).await.is_err() {
                    return String::new();
                }
                data.extend_from_slice(&chunk);
            }
            Ok(None) => break,
            _ => return String::new(),
        }
    }
    put(root, s, &data, false).unwrap_or_default()
}
pub(crate) fn plain(v: &Value) -> String {
    let mut result = String::new();
    let mut tag = false;
    for c in v.as_str().unwrap_or_default().chars().take(16000) {
        match c {
            '<' => tag = true,
            '>' => {
                tag = false;
                result.push(' ')
            }
            _ if !tag => result.push(c),
            _ => {}
        }
    }
    result
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
}
fn list(v: &Value) -> Vec<String> {
    v.as_array()
        .into_iter()
        .flatten()
        .map(|v| {
            if v.is_string() {
                plain(v)
            } else {
                plain(&v["description"])
            }
        })
        .filter(|s| !s.is_empty())
        .take(30)
        .collect()
}
fn parse_store(v: &Value, appid: u32) -> Result<Info> {
    if !v["name"].is_string() || v["steam_appid"].as_u64().is_some_and(|n| n != appid as u64) {
        return Err("No store details available".into());
    }
    let short = plain(&v["short_description"]);
    let long = plain(&v["about_the_game"]);
    let requirements = ["minimum", "recommended"]
        .iter()
        .map(|key| plain(&v["pc_requirements"][key]))
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n");
    Ok(Info {
        title: plain(&v["name"]),
        developer: list(&v["developers"]).join(", "),
        publisher: list(&v["publishers"]).join(", "),
        genres: list(&v["genres"]),
        features: list(&v["categories"]),
        description: if long.len() > short.len() {
            long
        } else {
            short
        },
        release: plain(&v["release_date"]["date"]),
        requirements,
        credit: format!("Steam · {appid}"),
        ..Default::default()
    })
}
// Preserve local corrections. Provider data fills only fields absent from the user's copy.
pub fn fill(local: &mut Value, fetched: &Value) {
    if let Some(fields) = fetched.as_object() {
        for (key, value) in fields {
            if key == "notes" || key == "title" {
                continue;
            }
            if local[key].is_null()
                || local[key] == ""
                || local[key].as_array().is_some_and(Vec::is_empty)
            {
                local[key] = value.clone();
            }
        }
    }
}
pub fn remember(root: &Path, appid: u32, mut info: Value) -> Result<Value> {
    let key = format!("game:steam:{appid}");
    let db = Db::open(&root.join("library.db"))?;
    db.tx(|| {
        if let Some(value) = db.one("SELECT value FROM metadata_cache WHERE id=?", &[&key])?
            && let Ok(prev) = serde_json::from_str::<Value>(&value)
        {
            fill(&mut info, &prev);
        }
        db.run(
            "INSERT OR REPLACE INTO metadata_cache VALUES(?,?,?)",
            &[&key, &info.to_string(), &now().to_string()],
        )?;
        Ok(info)
    })
}
pub async fn summary(root: &Path, c: &Client, appid: u32) -> Result<Value> {
    let data = cached(root, c, SteamStore.details_url(appid)?).await?;
    let info = parse_store(&data[appid.to_string()]["data"], appid)?;
    remember(root, appid, json!(info))
}
pub async fn details(
    root: &Path,
    c: &Client,
    appid: u32,
    q: std::sync::Arc<Queue>,
) -> Result<Value> {
    q.ready().await?;
    let data = cached(root, c, SteamStore.details_url(appid)?).await?;
    let v = &data[appid.to_string()]["data"];
    let mut i = parse_store(v, appid)?;
    let base =
        format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}");
    let get = |key: &str| v[key].as_str().unwrap_or_default();
    let (cover, bg, logo) = (
        format!("{base}/library_600x900.jpg"),
        format!("{base}/library_hero.jpg"),
        format!("{base}/logo.png"),
    );
    let mut work = vec![
        vec![cover, get("header_image").into()],
        vec![bg, get("background_raw").into()],
        vec![logo],
    ];
    work.extend(
        v["screenshots"]
            .as_array()
            .into_iter()
            .flatten()
            .take(5)
            .filter_map(|s| s["path_full"].as_str().map(|v| vec![v.to_owned()])),
    );
    let mut results = vec![String::new(); work.len()];
    q.total(work.len());
    let mut tasks = tokio::task::JoinSet::new();
    let slots = std::sync::Arc::new(tokio::sync::Semaphore::new(q.parallel()));
    for (idx, options) in work.into_iter().enumerate() {
        let (root, c, q, slots) = (root.to_owned(), c.clone(), q.clone(), slots.clone());
        tasks.spawn(async move {
            let _permit = slots.acquire().await.map_err(err)?;
            let mut key = String::new();
            for url in options {
                key = download(&root, &c, &url, &q).await;
                if !key.is_empty() {
                    break;
                }
            }
            q.progress(0, 1, true);
            Ok::<_, String>((idx, key))
        });
    }
    while let Some(task) = tasks.join_next().await {
        let (idx, key) = task.map_err(err)??;
        results[idx] = key
    }
    i.cover = results[0].clone();
    i.background = results[1].clone();
    i.logo = results[2].clone();
    i.screenshots = results
        .into_iter()
        .skip(3)
        .filter(|s| !s.is_empty())
        .collect();
    Ok(json!(i))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_mismatched_ids_and_keeps_personal_edits() {
        let row = json!({"steam_appid":781,"name":"Local title","short_description":"<p>One &amp; two</p>","developers":["Studio"],"pc_requirements":{"minimum":"<b>Minimum</b> 4 GB","recommended":"Recommended 8 GB"}});
        assert!(parse_store(&row, 782).is_err());
        let metadata = parse_store(&row, 781).unwrap();
        assert_eq!(metadata.description, "One & two");
        assert!(metadata.requirements.contains("8 GB"));
        let mut local =
            json!({"title":"Edited","developer":"Me","notes":"Private","description":""});
        fill(&mut local, &json!(metadata));
        assert_eq!(local["description"], "One & two");
        assert_eq!(local["developer"], "Me");
        assert_eq!(local["notes"], "Private");
        assert_eq!(local["title"], "Edited");
    }
    #[test]
    fn rejects_bad_avatar_payloads() {
        assert!(avatar(Path::new("."), "YWJj").is_err());
        assert!(avatar(Path::new("."), &"a".repeat(860000)).is_err());
    }
}
