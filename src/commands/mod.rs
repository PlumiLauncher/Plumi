use crate::{
    Result,
    database::Db,
    metadata,
    models::*,
    platforms::{self, Adapter, Provider},
    processes,
    services::*,
    settings, system,
    utils::*,
};
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
pub type Emitter = Arc<dyn Fn(Value) + Send + Sync>;
pub struct Engine {
    pub root: PathBuf,
    pub db_path: PathBuf,
    running: Mutex<HashMap<String, String>>,
    scanning: AtomicBool,
    cancel: AtomicBool,
    http: reqwest::Client,
    emit: Emitter,
    provider: tokio::sync::Mutex<()>,
    queue: Arc<transfers::Queue>,
}
impl Engine {
    pub fn new(root: PathBuf, emit: Emitter) -> Result<Arc<Self>> {
        for dir in ["cache", "custom", "avatars", "logs"] {
            fs::create_dir_all(root.join(dir)).map_err(err)?
        }
        let db_path = root.join("library.db");
        let db = Db::open(&db_path)?;
        db.migrate()?;
        processes::recover(&db)?;
        Ok(Arc::new(Self {
            root,
            db_path,
            running: Mutex::default(),
            scanning: AtomicBool::new(false),
            cancel: AtomicBool::new(false),
            http: metadata::client()?,
            queue: transfers::Queue::new(emit.clone(), &settings::prefs(&db)?),
            emit,
            provider: Default::default(),
        }))
    }
    pub fn db(&self) -> Result<Db> {
        Db::open(&self.db_path)
    }
    pub async fn run(self: Arc<Self>, action: Action) -> Result<Value> {
        match action {
            Action::Lookup { title } => {
                let _guard = self
                    .provider
                    .try_lock()
                    .map_err(|_| "A metadata request is in progress")?;
                metadata::lookup(&self.root, &self.http, &title).await
            }
            Action::Enrich { id, media } => {
                let game = read(&self.db()?, &id)?;
                if game.source != "steam"
                    || !numeric(&game.target)
                    || id != format!("steam:{}", game.target)
                {
                    return Err("Choose a matching store entry for this game".into());
                }
                let appid = game.target.parse().map_err(err)?;
                if !media {
                    return metadata::summary(&self.root, &self.http, appid).await;
                }
                let _guard = self
                    .provider
                    .try_lock()
                    .map_err(|_| "A metadata request is in progress")?;
                self.queue.begin();
                let info = tokio::select! {
                    _=self.queue.cancelled()=>return Err("Cancelled".into()),
                    v=metadata::details(&self.root,&self.http,appid,self.queue.clone())=>v?
                };
                metadata::remember(&self.root, appid, info)
            }
            Action::Match { appid } => {
                let _guard = self
                    .provider
                    .try_lock()
                    .map_err(|_| "A metadata request is in progress")?;
                self.queue.begin();
                tokio::select! {
                    _ = self.queue.cancelled()=>Err("Cancelled".into()),
                    v = metadata::details(&self.root, &self.http,appid,self.queue.clone())=>v
                }
            }
            Action::Transfer { action } => {
                self.queue.control(&action)?;
                Ok(Value::Null)
            }
            Action::Cancel => {
                self.cancel.store(true, Ordering::Relaxed);
                Ok(Value::Null)
            }
            action => tokio::task::spawn_blocking(move || self.sync(action))
                .await
                .map_err(err)?,
        }
    }
    fn log(&self, db: &Db, event: &str) {
        if !settings::prefs(db).is_ok_and(|p| p["logs"] == true) {
            return;
        }
        use std::io::Write;
        let file = self.root.join("logs").join("events.log");
        if fs::metadata(&file).is_ok_and(|m| m.len() > 1_000_000) {
            let _ = fs::rename(&file, file.with_extension("old"));
        }
        if let Ok(mut output) = fs::OpenOptions::new().create(true).append(true).open(file) {
            let _ = writeln!(output, "{} {event}", now());
        }
    }
    fn scan(&self, db: &Db, platform: Option<String>) -> Result<Value> {
        self.scanning
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .map_err(|_| "A scan is already in progress")?;
        self.cancel.store(false, Ordering::Relaxed);
        let result = (|| {
            let (platforms, games) =
                platforms::scan(platform.as_deref(), &settings::dirs(db)?, &self.cancel)?;
            let mut added = 0;
            db.tx(|| {
                let excluded = db
                    .rows("SELECT id FROM exclusions", &[])?
                    .into_iter()
                    .map(|mut r| r.remove(0))
                    .collect::<HashSet<_>>();
                let ids = games.iter().map(|g| &g.id).collect::<HashSet<_>>();
                let mut existing = HashSet::new();
                for row in db.rows("SELECT record FROM games", &[])? {
                    let mut g: Game = serde_json::from_str(&row[0]).map_err(err)?;
                    if platform.as_ref().is_some_and(|p| p != &g.platform) {
                        continue;
                    }
                    if g.source == "manual" {
                        let available = exe(&g.exe).is_ok();
                        if available != g.installed {
                            g.installed = available;
                            upsert(db, &g)?
                        }
                    } else if !ids.contains(&g.id)
                        && g.installed
                        && (matches!(g.source.as_str(), "steam" | "epic")
                            || !Path::new(&g.folder).is_dir())
                    {
                        g.installed = false;
                        upsert(db, &g)?
                    }
                    existing.insert(g.id);
                }
                for p in &platforms {
                    db.run(
                        "INSERT OR REPLACE INTO platforms VALUES(?,?)",
                        &[&p.id, &json!(p).to_string()],
                    )?;
                }
                for game in games {
                    if self.cancel.load(Ordering::Relaxed) {
                        return Err("Scan cancelled".into());
                    }
                    if existing.contains(&game.id) {
                        if read(db, &game.id).is_ok_and(|saved| saved.source == "manual") {
                            continue;
                        }
                        upsert(db, &game)?
                    } else if !excluded.contains(&game.id) {
                        upsert(db, &game)?;
                        existing.insert(game.id);
                        added += 1;
                    }
                }
                if added > 0 && settings::prefs(db)?["gameNotifications"] != false {
                    notify(db, "import", &added.to_string())?
                }
                Ok(())
            })?;
            Ok(json!({"platforms":platforms,"added":added}))
        })();
        self.scanning.store(false, Ordering::SeqCst);
        self.log(
            db,
            if result.is_ok() {
                "scan completed"
            } else {
                "scan interrupted"
            },
        );
        result
    }
    fn state(&self, id: &str, status: &str) {
        if let Ok(mut all) = self.running.lock() {
            if status.is_empty() {
                all.remove(id);
            } else {
                all.insert(id.into(), status.into());
            }
        }
        self.queue
            .gaming(self.running.lock().is_ok_and(|g| !g.is_empty()));
        (self.emit)(json!({"event":"process","id":id,"status":status}));
    }
    fn play(self: &Arc<Self>, db: &Db, id: String) -> Result<Value> {
        let game = read(db, &id)?;
        {
            let mut current = self.running.lock().map_err(err)?;
            if current.contains_key(&id) {
                return Err("Already running".into());
            }
            current.insert(id.clone(), "launching".into());
        }
        self.log(db, "launch requested");
        self.state(&id, "launching");
        let pid = match processes::start(&game) {
            Ok(p) => p,
            Err(e) => {
                self.state(&id, "");
                return Err(e);
            }
        };
        let engine = self.clone();
        std::thread::spawn(move || {
            let result = processes::watch(&engine.db_path, &game, pid, |s| engine.state(&id, s));
            if let Err(e) = result {
                (engine.emit)(json!({"event":"error","message":e}));
            }
            engine.state(&id, "");
        });
        Ok(Value::Null)
    }
    fn sync(self: &Arc<Self>, action: Action) -> Result<Value> {
        use Action::*;
        let db = self.db()?;
        match action {
            Snapshot => {
                let mut data = snapshot(&db)?;
                data["running"] = json!(*self.running.lock().map_err(err)?);
                return Ok(data);
            }
            Preferences { values } => {
                let previous = settings::prefs(&db)?;
                settings::write(&db, &values)?;
                if previous["avatar"] != values["avatar"]
                    && let Some(id) = previous["avatar"].as_str()
                {
                    metadata::forget_avatar(&self.root, id);
                }
                self.queue.preferences(&values);
            }
            Scan { platform } => return self.scan(&db, platform),
            Pick { kind } => {
                if let Some(path) = system::pick(&kind)? {
                    return Ok(if kind == "image" {
                        json!(metadata::user_art(&self.root, &path)?)
                    } else {
                        json!(path)
                    });
                }
            }
            Avatar { data } => return Ok(json!(metadata::avatar(&self.root, &data)?)),
            Art { id } => return metadata::art(&self.root, &id),
            Save { game } => return Ok(json!(save(&db, *game)?)),
            Flag { id, field, value } => {
                let sql = match field.as_str() {
                    "favorite" => "UPDATE games SET favorite=? WHERE id=?",
                    "hidden" => "UPDATE games SET hidden=? WHERE id=?",
                    _ => return Err("Unsupported flag".into()),
                };
                db.run(sql, &[if value { "1" } else { "0" }, &id])?
            }
            Remove { id } => {
                if self.running.lock().map_err(err)?.contains_key(&id) {
                    return Err("Close the game first".into());
                }
                db.tx(|| {
                    db.run(
                        "INSERT OR IGNORE INTO exclusions SELECT id FROM games WHERE id=?",
                        &[&id],
                    )?;
                    db.run("DELETE FROM games WHERE id=?", &[&id])
                })?
            }
            Launch { id } => return self.play(&db, id),
            Manage { id, action } => {
                if !matches!(action.as_str(), "install" | "uninstall") {
                    return Err("Unsupported action".into());
                }
                let game = read(&db, &id)?;
                let uri = Provider(&game.source).request(&game, &action)?;
                if action == "install"
                    || system::confirm("Open uninstall request in Steam?", &game.info.title)
                {
                    system::open(&uri)?
                }
            }
            Client { platform } => system::client(&platform)?,
            Folder { id } => system::folder(Path::new(&read(&db, &id)?.folder))?,
            Shortcut { id } => system::shortcut(&read(&db, &id)?)?,
            History { id } => return history(&db, &id),
            Collection { id, name, icon } => {
                let name = clean(&name, 72);
                if name.is_empty() {
                    return Err("Enter a name".into());
                }
                let id = match id {
                    Some(id) => id,
                    None => nonce()?,
                };
                db.tx(|| {
                    db.run(
                        "INSERT OR IGNORE INTO collections VALUES(?,?,?)",
                        &[&id, &name, &clean(&icon, 16)],
                    )?;
                    db.run(
                        "UPDATE collections SET name=?,icon=? WHERE id=?",
                        &[&name, &clean(&icon, 16), &id],
                    )
                })?;
                return Ok(json!(id));
            }
            DeleteCollection { id } => db.run("DELETE FROM collections WHERE id=?", &[&id])?,
            Member { id, game, add } => db.run(
                if add {
                    "INSERT OR IGNORE INTO memberships VALUES(?,?)"
                } else {
                    "DELETE FROM memberships WHERE collection=? AND game=?"
                },
                &[&id, &game],
            )?,
            Notifications { action } => db.run(
                match action.as_str() {
                    "clear" => "DELETE FROM notifications",
                    "read" => "UPDATE notifications SET read=1",
                    _ => return Err("Invalid action".into()),
                },
                &[],
            )?,
            Clear { kind } => clear(&db, &self.root, &kind)?,
            Backup { restore } => return backup(&db, restore),
            Directory { remove, platform } => {
                let mut dirs = settings::dirs(&db)?;
                if let Some(path) = remove {
                    dirs.retain(|v| v.path != path || v.platform != platform)
                } else if let Some(path) = system::pick("folder")? {
                    let s = path.to_string_lossy();
                    if !local(&s)
                        || path.parent().is_none()
                        || !PLATFORMS.contains(&platform.as_str())
                    {
                        return Err("Select a specific local games directory".into());
                    }
                    if !dirs.iter().any(|d| d.path == s && d.platform == platform) {
                        dirs.push(crate::models::Directory {
                            platform,
                            path: s.into_owned(),
                        })
                    }
                }
                db.run(
                    "INSERT OR REPLACE INTO preferences VALUES('roots',?)",
                    &[&json!(dirs).to_string()],
                )?
            }
            Open { kind } => match kind.as_str() {
                "data" => system::folder(&self.root)?,
                "logs" => system::folder(&self.root.join("logs"))?,
                "store" => system::open("https://store.steampowered.com/")?,
                "epic" => system::open("https://store.epicgames.com/")?,
                "gog" => system::open("https://www.gog.com/")?,
                "rescan" => db.run("DELETE FROM exclusions", &[])?,
                _ => return Err("Unsupported location".into()),
            },
            _ => return Err("Unsupported operation".into()),
        }
        Ok(Value::Null)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_profile_and_cached_details_survive_restart() {
        let path = std::env::temp_dir().join(nonce().unwrap());
        let engine = Engine::new(path.clone(), Arc::new(|_| {})).unwrap();
        engine
            .sync(Action::Preferences {
                values: json!({"username":"Plumi","setup":true,"avatar":"","onlineDetails":false}),
            })
            .unwrap();
        let entry = Game::new("steam", "22222222", "Test title", &path);
        upsert(&engine.db().unwrap(), &entry).unwrap();
        metadata::remember(
            &path,
            22222222,
            json!({"description":"Saved locally","notes":"Never import these"}),
        )
        .unwrap();
        drop(engine);
        let reopened = Engine::new(path.clone(), Arc::new(|_| {})).unwrap();
        let snapshot = reopened.sync(Action::Snapshot).unwrap();
        assert_eq!(snapshot["prefs"]["username"], "Plumi");
        assert_eq!(snapshot["prefs"]["setup"], true);
        assert_eq!(snapshot["games"][0]["info"]["description"], "Saved locally");
        assert_eq!(snapshot["games"][0]["info"]["notes"], "");
        drop(reopened);
        fs::remove_dir_all(path).unwrap();
    }
    #[tokio::test]
    async fn end_to_end() {
        let path = std::env::temp_dir().join(nonce().unwrap());
        let e = Engine::new(path.clone(), Arc::new(|_| {})).unwrap();
        let dir = path.join("steamapps");
        fs::create_dir_all(dir.join("common/Game A")).unwrap();
        fs::write(dir.join("appmanifest_99999123.acf"),r#""AppState" { "appid" "99999123" "name" "Game A" "installdir" "Game A" "StateFlags" "4" }"#).unwrap();
        let db = e.db().unwrap();
        db.run(
            "INSERT INTO preferences VALUES('roots',?)",
            &[&json!([{"path":path,"platform":"steam"}]).to_string()],
        )
        .unwrap();
        let scan = e
            .clone()
            .run(Action::Scan {
                platform: Some("steam".into()),
            })
            .await
            .unwrap();
        let id = "steam:99999123".to_owned();
        assert!(scan["added"].as_u64().unwrap() >= 1);
        assert!(read(&db, &id).is_ok());
        let again = e
            .sync(Action::Scan {
                platform: Some("steam".into()),
            })
            .unwrap();
        assert_eq!(again["added"], 0);
        e.sync(Action::Flag {
            id: id.clone(),
            field: "favorite".into(),
            value: true,
        })
        .unwrap();
        let key = e
            .sync(Action::Collection {
                id: None,
                name: "Night".into(),
                icon: "star".into(),
            })
            .unwrap()
            .as_str()
            .unwrap()
            .to_owned();
        e.sync(Action::Member {
            id: key,
            game: id.clone(),
            add: true,
        })
        .unwrap();
        e.sync(Action::Scan {
            platform: Some("steam".into()),
        })
        .unwrap();
        let v = e.sync(Action::Snapshot).unwrap();
        assert!(
            v["games"]
                .as_array()
                .unwrap()
                .iter()
                .any(|g| g["id"] == id && g["favorite"] == true)
        );
        assert_eq!(v["collections"][0]["ids"][0], id);
        e.sync(Action::Remove { id: id.clone() }).unwrap();
        assert!(
            snapshot(&db).unwrap()["collections"][0]["ids"]
                .as_array()
                .unwrap()
                .is_empty()
        );
        assert!(dir.join("common/Game A").exists());
        e.sync(Action::Scan {
            platform: Some("steam".into()),
        })
        .unwrap();
        assert!(read(&db, &id).is_err());
        e.sync(Action::Open {
            kind: "rescan".into(),
        })
        .unwrap();
        e.sync(Action::Scan {
            platform: Some("steam".into()),
        })
        .unwrap();
        assert!(read(&db, &id).is_ok());
        drop(db);
        drop(e);
        fs::remove_dir_all(path).unwrap()
    }
}
