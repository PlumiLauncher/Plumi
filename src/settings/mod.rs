use crate::{Result, database::Db, models::Directory, utils::*};
use serde_json::{Value, json};
pub fn prefs(db: &Db) -> Result<Value> {
    Ok(serde_json::from_str(
        &db.one("SELECT value FROM preferences WHERE id='ui'", &[])?
            .unwrap_or_default(),
    )
    .unwrap_or(json!({})))
}
pub fn dirs(db: &Db) -> Result<Vec<Directory>> {
    Ok(serde_json::from_str(
        &db.one("SELECT value FROM preferences WHERE id='roots'", &[])?
            .unwrap_or_default(),
    )
    .unwrap_or_default())
}
pub fn write(db: &Db, value: &Value) -> Result<()> {
    let Some(obj) = value.as_object() else {
        return Err("Invalid preferences".into());
    };
    if value.to_string().len() > 64_000
        || obj.values().any(|v| v.is_object())
        || obj.keys().any(|key| {
            !safe_key(key) || ["password", "secret", "token", "__proto__"].contains(&key.as_str())
        })
    {
        return Err("Invalid preferences".into());
    }
    db.run(
        "INSERT OR REPLACE INTO preferences VALUES('ui',?)",
        &[&value.to_string()],
    )
}
