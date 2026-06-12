//! Vault access: the vault is a folder of markdown files with YAML frontmatter.
//! `vault/projects/<slug>.md` and `vault/people/<slug>.md` are the only stores.

use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn config_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("vault.json"))
}

#[derive(Default, Clone, serde::Serialize, serde::Deserialize)]
pub struct Settings {
    pub vault_path: Option<String>,
    pub agent_webhook_url: Option<String>,
}

pub fn read_settings(app: &AppHandle) -> Settings {
    config_file(app)
        .ok()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn write_settings(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let cfg = config_file(app)?;
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(cfg, json).map_err(|e| e.to_string())
}

fn default_vault() -> PathBuf {
    // In dev, use the repo's vault/ next to app/. In release, use Documents.
    #[cfg(debug_assertions)]
    {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("vault")
    }
    #[cfg(not(debug_assertions))]
    {
        dirs::document_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("ProjectVault")
    }
}

pub fn vault_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = read_settings(app)
        .vault_path
        .map(PathBuf::from)
        .unwrap_or_else(default_vault);
    for sub in ["projects", "people", "attachments"] {
        fs::create_dir_all(dir.join(sub)).map_err(|e| e.to_string())?;
    }
    Ok(dir)
}

fn valid_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn entry_path(app: &AppHandle, kind: &str, slug: &str) -> Result<PathBuf, String> {
    if !matches!(kind, "projects" | "people") {
        return Err(format!("invalid kind: {kind}"));
    }
    if !valid_slug(slug) {
        return Err(format!("invalid slug: {slug}"));
    }
    Ok(vault_dir(app)?.join(kind).join(format!("{slug}.md")))
}

#[derive(serde::Serialize)]
pub struct EntryFile {
    slug: String,
    content: String,
}

#[tauri::command]
pub fn get_vault_path(app: AppHandle) -> Result<String, String> {
    Ok(vault_dir(&app)?.to_string_lossy().to_string())
}

#[tauri::command]
pub fn set_vault_path(app: AppHandle, path: String) -> Result<(), String> {
    let mut settings = read_settings(&app);
    settings.vault_path = Some(path);
    write_settings(&app, &settings)
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Settings {
    read_settings(&app)
}

#[tauri::command]
pub fn set_agent_webhook(app: AppHandle, url: String) -> Result<(), String> {
    let mut settings = read_settings(&app);
    settings.agent_webhook_url = Some(url);
    write_settings(&app, &settings)
}

#[tauri::command]
pub fn list_entries(app: AppHandle, kind: String) -> Result<Vec<EntryFile>, String> {
    if !matches!(kind.as_str(), "projects" | "people") {
        return Err(format!("invalid kind: {kind}"));
    }
    let dir = vault_dir(&app)?.join(&kind);
    let mut out = Vec::new();
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let slug = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();
        if !valid_slug(&slug) {
            continue;
        }
        let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        out.push(EntryFile { slug, content });
    }
    out.sort_by(|a, b| a.slug.cmp(&b.slug));
    Ok(out)
}

#[tauri::command]
pub fn write_entry(app: AppHandle, kind: String, slug: String, content: String) -> Result<(), String> {
    let path = entry_path(&app, &kind, &slug)?;
    let created = !path.exists();
    fs::write(path, content).map_err(|e| e.to_string())?;
    crate::events::log_event(
        &app,
        if created { "create_entry" } else { "update_entry" },
        serde_json::json!({ "kind": kind, "slug": slug }),
    );
    Ok(())
}

#[tauri::command]
pub fn delete_entry(app: AppHandle, kind: String, slug: String) -> Result<(), String> {
    let path = entry_path(&app, &kind, &slug)?;
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
        crate::events::log_event(&app, "delete_entry", serde_json::json!({ "kind": kind, "slug": slug }));
    }
    Ok(())
}
