//! Windows integration harness. The Tauri binary calls the same Engine in process.
use plumi_core::{commands::Engine, models::Action, utils::env};
use serde_json::{Value, json};
use std::{
    io::{self, BufRead},
    sync::Arc,
};
#[tokio::main]
async fn main() {
    let root = if std::env::args().any(|v| v == "--isolated") {
        std::env::temp_dir().join(format!("plumi-test-{}", std::process::id()))
    } else {
        env("LOCALAPPDATA").join("app.plumi.preview")
    };
    let e = match Engine::new(root, Arc::new(|v| println!("{}", json!({"push":v})))) {
        Ok(x) => x,
        Err(m) => {
            eprintln!("{m}");
            return;
        }
    };
    for raw in io::stdin().lock().lines().map_while(|l| l.ok()) {
        let Ok(v) = serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) else {
            continue;
        };
        let id = v["id"].as_u64().unwrap_or_default();
        let engine = e.clone();
        tokio::spawn(async move {
            let result = match serde_json::from_value::<Action>(v["request"].clone()) {
                Ok(action) => engine.run(action).await,
                Err(_) => Err("Invalid request".to_owned()),
            };
            match result {
                Ok(data) => println!("{}", json!({"id":id,"data":data})),
                Err(error) => println!("{}", json!({"id":id,"error":error})),
            }
        });
    }
}
