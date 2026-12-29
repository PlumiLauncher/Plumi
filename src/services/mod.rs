pub mod transfers;
use crate::{Result, database::Db, models::*, settings, utils::*};
use serde_json::{Value, json};
use std::{fs, path::Path};
pub fn read(db: &Db, id: &str) -> Result<Game> {
    let raw = db
        .one("SELECT record FROM games WHERE id=?", &[id])?
        .ok_or("Game no longer exists")?;
    let mut g: Game = serde_json::from_str(&raw).map_err(err)?;
    if let Some(o) = db.one("SELECT value FROM overrides WHERE game=?", &[id])? {
        g.info = serde_json::from_str(&o).map_err(err)?
    }
    Ok(g)
}
pub fn upsert(db: &Db, g: &Game) -> Result<()> {
    let value = serde_json::to_string(g).map_err(err)?;
    db.run(
        "INSERT OR IGNORE INTO games(id,record,added) VALUES(?,?,?)",
        &[&g.id, &value, &now().to_string()],
    )?;
    db.run(
        "UPDATE games SET record=? WHERE id=? AND record<>?",
        &[&value, &g.id, &value],
    )
}
pub fn save(db: &Db, mut g: Game) -> Result<String> {
    g.info.title = clean(&g.info.title, 180);
    if g.info.title.is_empty()
        || !PLATFORMS.contains(&g.platform.as_str())
        || serde_json::to_string(&g.info).map_err(err)?.len() > 150_000
    {
        return Err("Check game name and metadata".into());
    }
    let existing = if g.id.is_empty() {
        None
    } else {
        Some(read(db, &g.id)?)
    };
    if existing.as_ref().is_none_or(|e| e.source == "manual")
        || existing.as_ref().is_some_and(|e| {
            e.exe != g.exe && !matches!(e.source.as_str(), "steam" | "epic" | "xbox")
        })
    {
        let path = exe(&g.exe)?;
        if g.args.len() > 128
            || g.args.iter().any(|s| s.len() > 4096 || s.contains('\0'))
            || (!g.cwd.is_empty() && (!local(&g.cwd) || !Path::new(&g.cwd).is_dir()))
        {
            return Err("Invalid arguments or working directory".into());
        }
        if existing
            .as_ref()
            .is_none_or(|v| v.exe != g.exe || v.args != g.args || v.cwd != g.cwd)
            && !crate::system::confirm(
                "Allow this launch target?",
                &format!(
                    "{}\n{}\nArguments: {:?}\nWorking directory: {}\n\nOnly add applications you trust.",
                    g.info.title, g.exe, g.args, g.cwd
                ),
            )
        {
            return Err("Cancelled".into());
        }
        if g.id.is_empty() {
            g.id = format!("manual:{}", id(&path.to_string_lossy().to_lowercase()));
            if read(db, &g.id).is_ok() {
                return Err("This executable is already in your library".into());
            }
        }
        g.folder = Path::new(&g.exe)
            .parent()
            .ok_or("Missing directory")?
            .to_string_lossy()
            .into_owned();
        g.source = "manual".into();
        g.target = String::new();
        g.installed = true;
        g.size = 0;
        upsert(db, &g)?;
    }
    db.run(
        "INSERT OR REPLACE INTO overrides VALUES(?,?)",
        &[&g.id, &serde_json::to_string(&g.info).map_err(err)?],
    )?;
    Ok(g.id)
}
pub fn notify(db: &Db, kind: &str, text: &str) -> Result<()> {
    if settings::prefs(db)?["notifications"] == false {
        return Ok(());
    }
    db.run(
        "INSERT INTO notifications(kind,message,created) VALUES(?,?,?)",
        &[kind, &clean(text, 250), &now().to_string()],
    )?;
    db.run("DELETE FROM notifications WHERE id NOT IN (SELECT id FROM notifications ORDER BY id DESC LIMIT 100)",&[])
}
fn n(s: &str) -> u64 {
    s.parse().unwrap_or(0)
}
pub fn snapshot(db: &Db) -> Result<Value> {
    let rows=db.rows("SELECT g.record, g.added, g.favorite, g.hidden, o.value, s.played, s.last, m.value FROM games g LEFT JOIN metadata_cache m ON m.id='game:'||g.id LEFT JOIN overrides o ON o.game=g.id LEFT JOIN (SELECT game, SUM(COALESCE(ended,seen)-started) AS played, MAX(started) AS last FROM game_sessions GROUP BY game) s ON s.game=g.id ORDER BY g.added DESC,g.id",&[])?;
    let mut games = Vec::with_capacity(rows.len());
    for row in rows {
        let mut g: Value = serde_json::from_str(&row[0]).map_err(err)?;
        if !row[4].is_empty() {
            g["info"] = serde_json::from_str(&row[4]).map_err(err)?
        }
        if !row[7].is_empty()
            && let Ok(info) = serde_json::from_str::<Value>(&row[7])
        {
            crate::metadata::fill(&mut g["info"], &info);
        }
        g["added"] = json!(n(&row[1]));
        g["favorite"] = json!(row[2] == "1");
        g["hidden"] = json!(row[3] == "1");
        g["played"] = json!(n(&row[5]));
        g["last"] = json!(n(&row[6]));
        games.push(g)
    }
    let platforms = db
        .rows("SELECT record FROM platforms ORDER BY rowid", &[])?
        .into_iter()
        .map(|row| serde_json::from_str::<Platform>(&row[0]).map_err(err))
        .collect::<Result<Vec<_>>>()?;
    let collections=db.rows("SELECT c.id,c.name,c.icon,group_concat(m.game,',') FROM collections c LEFT JOIN memberships m ON m.collection=c.id GROUP BY c.id ORDER BY c.name COLLATE NOCASE",&[])?.into_iter().map(|r|json!({"id":r[0],"name":r[1],"icon":r[2],"ids":r[3].split(',').filter(|s|!s.is_empty()).collect::<Vec<_>>()})).collect::<Vec<_>>();
    let notices = db
        .rows(
            "SELECT id,kind,message,created,read FROM notifications ORDER BY id DESC LIMIT 100",
            &[],
        )?
        .into_iter()
        .map(|r| json!({"id":n(&r[0]),"kind":r[1],"text":r[2],"time":n(&r[3]),"read":r[4]=="1"}))
        .collect::<Vec<_>>();
    Ok(
        json!({"games":games,"platforms":platforms,"collections":collections,"notices":notices,"prefs":settings::prefs(db)?,"dirs":settings::dirs(db)?}),
    )
}
pub fn history(db: &Db, key: &str) -> Result<Value> {
    Ok(Value::Array(db.rows("SELECT started,seen,ended FROM game_sessions WHERE game=? ORDER BY started DESC LIMIT 200",&[key])?.into_iter().map(|r|json!({"start":n(&r[0]),"end":n(&r[1]),"active":r[2].is_empty()})).collect()))
}
pub fn clear(db: &Db, root: &Path, kind: &str) -> Result<()> {
    if matches!(kind, "all" | "metadata") {
        db.run("DELETE FROM metadata_cache", &[])?
    }
    if matches!(kind, "all" | "art") {
        let dir = root.join("cache");
        for file in entries(&dir) {
            if file.is_file()
                && file.file_name().is_some_and(|f| f.len() == 64)
                && inside(&dir, &file)
            {
                fs::remove_file(file).map_err(err)?
            }
        }
        db.run("DELETE FROM artwork_cache WHERE file='cache'", &[])?;
    }
    Ok(())
}
pub fn backup(db: &Db, restore: bool) -> Result<Value> {
    let dialog = rfd::FileDialog::new().add_filter("Plumi JSON", &["json"]);
    if !restore {
        let Some(path) = dialog.set_file_name("Plumi-library.json").save_file() else {
            return Ok(Value::Null);
        };
        let s = snapshot(db)?;
        let data = json!({"format":"plumi-1","games":s["games"],"collections":s["collections"]});
        fs::write(path, serde_json::to_vec_pretty(&data).map_err(err)?).map_err(err)?;
        return Ok(json!(true));
    }
    let Some(path) = dialog.pick_file() else {
        return Ok(Value::Null);
    };
    let data: Value =
        serde_json::from_str(&bounded(&path, 64_000_000).ok_or("Cannot read backup")?)
            .map_err(err)?;
    if data["format"] != "plumi-1" {
        return Err("Unknown backup format".into());
    }
    if !crate::system::confirm(
        "Import library?",
        "Restore favorites, notes, metadata and collections for matching games. Imported launch paths and arguments are ignored.",
    ) {
        return Ok(Value::Null);
    }
    db.tx(|| {
        let mut count = 0;
        for val in data["games"].as_array().ok_or("Invalid games")? {
            let key = val["id"].as_str().ok_or("Missing game ID")?;
            if read(db, key).is_err() {
                continue;
            }
            let info: Info = serde_json::from_value(val["info"].clone()).map_err(err)?;
            db.run(
                "INSERT OR REPLACE INTO overrides VALUES(?,?)",
                &[key, &json!(info).to_string()],
            )?;
            db.run(
                "UPDATE games SET favorite=?,hidden=? WHERE id=?",
                &[
                    if val["favorite"] == true { "1" } else { "0" },
                    if val["hidden"] == true { "1" } else { "0" },
                    key,
                ],
            )?;
            count += 1;
        }
        for v in data["collections"]
            .as_array()
            .ok_or("Invalid collections")?
        {
            let key = v["id"]
                .as_str()
                .filter(|k| safe_key(k))
                .ok_or("Invalid ID")?;
            db.run(
                "INSERT OR IGNORE INTO collections VALUES(?,?,?)",
                &[
                    key,
                    &clean(v["name"].as_str().unwrap_or(""), 72),
                    &clean(v["icon"].as_str().unwrap_or(""), 16),
                ],
            )?;
            for id in v["ids"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
            {
                db.run(
                    "INSERT OR IGNORE INTO memberships SELECT ?,id FROM games WHERE id=?",
                    &[key, id],
                )?;
            }
        }
        Ok(json!(count))
    })
}
