use serde::{Deserialize, Serialize};
use serde_json::Value;
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Info {
    pub title: String,
    pub description: String,
    pub developer: String,
    pub publisher: String,
    pub release: String,
    pub genres: Vec<String>,
    pub notes: String,
    pub cover: String,
    pub background: String,
    pub logo: String,
    pub screenshots: Vec<String>,
    pub features: Vec<String>,
    pub requirements: String,
    pub credit: String,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Game {
    pub id: String,
    pub platform: String,
    pub source: String,
    pub target: String,
    pub folder: String,
    pub exe: String,
    pub args: Vec<String>,
    pub cwd: String,
    pub size: u64,
    pub installed: bool,
    pub info: Info,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Platform {
    pub id: String,
    pub path: String,
    pub client: String,
    pub count: usize,
    pub detected: bool,
    pub can_open: bool,
    pub can_install: bool,
    pub method: String,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Directory {
    pub platform: String,
    pub path: String,
}
#[derive(Debug, Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", deny_unknown_fields)]
pub enum Action {
    Snapshot,
    Preferences {
        values: Value,
    },
    Scan {
        platform: Option<String>,
    },
    Cancel,
    Transfer {
        action: String,
    },
    Pick {
        kind: String,
    },
    Avatar {
        data: String,
    },
    Art {
        id: String,
    },
    Save {
        game: Box<Game>,
    },
    Flag {
        id: String,
        field: String,
        value: bool,
    },
    Remove {
        id: String,
    },
    Launch {
        id: String,
    },
    Manage {
        id: String,
        action: String,
    },
    Client {
        platform: String,
    },
    Folder {
        id: String,
    },
    Shortcut {
        id: String,
    },
    History {
        id: String,
    },
    Collection {
        id: Option<String>,
        name: String,
        icon: String,
    },
    DeleteCollection {
        id: String,
    },
    Member {
        id: String,
        game: String,
        add: bool,
    },
    Notifications {
        action: String,
    },
    Clear {
        kind: String,
    },
    Backup {
        restore: bool,
    },
    Directory {
        remove: Option<String>,
        platform: String,
    },
    Lookup {
        title: String,
    },
    Enrich {
        id: String,
        media: bool,
    },
    Match {
        appid: u32,
    },
    Open {
        kind: String,
    },
}
pub const PLATFORMS: [&str; 13] = [
    "steam", "epic", "xbox", "ubisoft", "ea", "battle", "gog", "rockstar", "riot", "roblox",
    "amazon", "osu", "other",
];
impl Game {
    pub fn new(platform: &str, target: &str, title: &str, folder: &std::path::Path) -> Self {
        Self {
            id: format!("{platform}:{target}"),
            platform: platform.into(),
            source: platform.into(),
            target: target.into(),
            folder: folder.to_string_lossy().into_owned(),
            info: Info {
                title: title.trim().to_owned(),
                ..Info::default()
            },
            installed: true,
            ..Self::default()
        }
    }
}
