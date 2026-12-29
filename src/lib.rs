pub type Result<T> = std::result::Result<T, String>;
pub mod database;
pub mod models;
pub mod platforms;
pub mod processes;
pub mod settings;
pub mod system;
pub mod utils;

pub mod metadata;

pub mod commands;
pub mod services;
