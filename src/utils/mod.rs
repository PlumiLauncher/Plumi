use crate::Result;
use sha2::{Digest, Sha256};
use std::{
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}
pub fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub fn id(v: &str) -> String {
    format!("{:x}", Sha256::digest(v.as_bytes()))
}
pub fn nonce() -> Result<String> {
    let mut bytes = [0_u8; 32];
    getrandom::fill(&mut bytes).map_err(err)?;
    Ok(id(&format!("{bytes:?}")))
}
pub fn bounded(path: &Path, max: u64) -> Option<String> {
    let m = path.metadata().ok()?;
    if !m.is_file() || m.len() > max {
        return None;
    }
    std::fs::read_to_string(path).ok()
}
pub fn inside(root: &Path, path: &Path) -> bool {
    match (root.canonicalize(), path.canonicalize()) {
        (Ok(root), Ok(p)) => p.starts_with(root),
        _ => false,
    }
}
pub fn local(v: &str) -> bool {
    let b = v.as_bytes();
    b.len() > 3
        && b[0].is_ascii_alphabetic()
        && b[1] == b':'
        && b"/\\".contains(&b[2])
        && !v[2..].contains([':', '\0', '"'])
        && !v.chars().any(char::is_control)
}
pub fn exe(v: &str) -> Result<PathBuf> {
    let p = Path::new(v);
    if !local(v) || !p.is_file() || !p.extension().is_some_and(|s| s.eq_ignore_ascii_case("exe")) {
        return Err("Choose an existing local .exe file".into());
    }
    let resolved = p.canonicalize().map_err(err)?;
    if !resolved
        .extension()
        .is_some_and(|s| s.eq_ignore_ascii_case("exe"))
        || resolved.to_string_lossy().starts_with(r"\\?\UNC\")
    {
        return Err("Use a local executable".into());
    }
    Ok(resolved)
}
pub fn safe_key(s: &str) -> bool {
    !s.is_empty()
        && s.len() < 200
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
}
pub fn numeric(s: &str) -> bool {
    s.bytes().all(|c| c.is_ascii_digit()) && s.parse::<u32>().is_ok_and(|n| n > 0)
}
pub fn entries(p: &Path) -> impl Iterator<Item = PathBuf> + use<> {
    std::fs::read_dir(p)
        .into_iter()
        .flatten()
        .filter_map(|d| d.ok().map(|e| e.path()))
}
pub fn env(key: &str) -> PathBuf {
    std::env::var_os(key)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"Z:\__missing_plumi_folder"))
}
pub fn clean(s: &str, limit: usize) -> String {
    s.chars()
        .filter(|c| !c.is_control() || *c == '\n')
        .take(limit)
        .collect::<String>()
        .trim()
        .to_owned()
}
