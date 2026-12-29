use crate::{
    Result,
    database::Db,
    models::Game,
    platforms::{Adapter, Provider},
    system,
    utils::*,
};
use std::{collections::HashSet, path::Path, process::Command, time::Duration};
use windows_sys::Win32::{
    Foundation::{CloseHandle, INVALID_HANDLE_VALUE},
    System::{Diagnostics::ToolHelp::*, Threading::*},
};
fn image(pid: u32) -> Option<String> {
    // The handle only has query access and is closed on both success and failure.
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if h.is_null() {
            return None;
        }
        let mut buf = vec![0; 32768];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len);
        CloseHandle(h);
        (ok != 0).then(|| String::from_utf16_lossy(&buf[..len as usize]))
    }
}
fn matches(g: &Game, path: &str) -> bool {
    if !matches!(
        g.source.as_str(),
        "steam" | "epic" | "xbox" | "osu" | "battle" | "riot" | "ubisoft"
    ) {
        return !g.exe.is_empty() && g.exe.eq_ignore_ascii_case(path);
    }
    let root = g
        .folder
        .trim_end_matches(['\\', '/'])
        .replace('/', r"\")
        .to_lowercase()
        + r"\";
    let path = path.to_lowercase();
    root.len() > 4
        && path.starts_with(&root)
        && ![
            "crashreport",
            "unins",
            "redist",
            "installer",
            "crashpad",
            "anticheat",
        ]
        .iter()
        .any(|w| path.contains(w))
}
fn find(g: &Game, skip: &HashSet<u32>) -> Option<u32> {
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return None;
        }
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut ok = Process32FirstW(snap, &mut entry);
        let mut found = None;
        while ok != 0 {
            let pid = entry.th32ProcessID;
            if !skip.contains(&pid) && image(pid).is_some_and(|p| matches(g, &p)) {
                found = Some(pid);
                break;
            }
            ok = Process32NextW(snap, &mut entry)
        }
        CloseHandle(snap);
        found
    }
}
pub fn start(g: &Game) -> Result<Option<u32>> {
    if !g.installed {
        return Err("Game not installed".into());
    }
    if matches!(g.source.as_str(), "steam" | "epic" | "xbox")
        || (g.source == "ubisoft" && numeric(&g.target))
    {
        let uri = Provider(&g.source).request(g, "run")?;
        system::open(&uri)?;
        return Ok(None);
    }
    let file = exe(&g.exe)?;
    if g.source != "manual"
        && !system::confirm(
            "Confirm detected game",
            &format!("Launch {}?\n{}", g.info.title, g.exe),
        )
    {
        return Err("Launch cancelled".into());
    }
    let mut command = Command::new(&file);
    command.args(&g.args);
    if !g.cwd.is_empty() {
        if !local(&g.cwd) || !Path::new(&g.cwd).is_dir() {
            return Err("Check the working directory".into());
        }
        command.current_dir(&g.cwd);
    } else if let Some(parent) = file.parent() {
        command.current_dir(parent);
    }
    let child = command.spawn().map_err(err)?;
    if matches!(g.source.as_str(), "riot" | "battle" | "osu") {
        return Ok(None);
    }
    Ok(Some(child.id()))
}
pub fn recover(db: &Db) -> Result<()> {
    db.run(
        "UPDATE game_sessions SET ended=seen WHERE ended IS NULL",
        &[],
    )
}
pub fn watch(db_path: &Path, g: &Game, pid: Option<u32>, state: impl Fn(&str)) -> Result<()> {
    let mut pid = pid;
    let start = now();
    while pid.is_none() && now().saturating_sub(start) < 55 {
        std::thread::sleep(Duration::from_millis(1800));
        pid = find(g, &HashSet::new())
    }
    let Some(mut pid) = pid else {
        return Err("The platform opened, but no game process was detected.".into());
    };
    let db = Db::open(db_path)?;
    let time = now().to_string();
    db.run(
        "INSERT INTO game_sessions(game,started,seen,pid) VALUES(?,?,?,?)",
        &[&g.id, &time, &time, &pid.to_string()],
    )?;
    state("running");
    let mut seen = now();
    loop {
        std::thread::sleep(Duration::from_secs(2));
        if !image(pid).is_some_and(|p| matches(g, &p)) {
            if g.source != "manual"
                && let Some(next) = find(g, &HashSet::from([pid]))
            {
                pid = next
            } else {
                break;
            }
        }
        if now().saturating_sub(seen) >= 15 {
            seen = now();
            db.run(
                "UPDATE game_sessions SET seen=?,pid=? WHERE game=? AND ended IS NULL",
                &[&seen.to_string(), &pid.to_string(), &g.id],
            )?;
        }
    }
    let time = now().to_string();
    db.run(
        "UPDATE game_sessions SET seen=?,ended=? WHERE game=? AND ended IS NULL",
        &[&time, &time, &g.id],
    )?;
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn launch_test_child() {
        if std::env::args().any(|s| s == "--exact") {
            std::thread::sleep(Duration::from_millis(700));
        }
    }
    #[test]
    fn real_child_session() {
        let dir = std::env::temp_dir().join(nonce().unwrap());
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("test.db");
        let db = Db::open(&file).unwrap();
        db.migrate().unwrap();
        let g = Game {
            id: "manual:test".into(),
            source: "manual".into(),
            exe: std::env::current_exe()
                .unwrap()
                .to_string_lossy()
                .into_owned(),
            args: vec![
                "--exact".into(),
                "processes::tests::launch_test_child".into(),
            ],
            installed: true,
            ..Default::default()
        };
        crate::services::upsert(&db, &g).unwrap();
        let pid = start(&g).unwrap();
        assert!(pid.is_some());
        watch(&file, &g, pid, |status| assert_eq!(status, "running")).unwrap();
        let h = crate::services::history(&db, &g.id).unwrap();
        assert_eq!(h[0]["active"], false);
        assert!(h[0]["end"].as_u64() > h[0]["start"].as_u64());
        db.run(
            "INSERT INTO game_sessions(game,started,seen,pid) VALUES('manual:test',10,26,5)",
            &[],
        )
        .unwrap();
        recover(&db).unwrap();
        assert_eq!(
            db.one("SELECT ended FROM game_sessions WHERE pid=5", &[])
                .unwrap()
                .as_deref(),
            Some("26")
        );
        drop(db);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn verifies_windows_process() {
        let path = image(std::process::id()).unwrap();
        assert!(exe(&path).is_ok());
        assert!(exe(r"C:\bad.exe.cmd").is_err());
        let mut g = Game {
            source: "steam".into(),
            folder: r"C:\Games\Space".into(),
            ..Default::default()
        };
        assert!(matches(&g, r"C:\Games\Space\Bin\game.exe"));
        assert!(!matches(&g, r"C:\Games\Space2\other.exe"));
        g.source = "manual".into();
        g.exe = path.clone();
        assert!(matches(&g, &path))
    }
}
