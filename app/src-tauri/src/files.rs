//! Per-project file browsing: vault attachments + local repo tree.

use crate::vault;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::AppHandle;

#[derive(serde::Serialize)]
pub struct FileEntry {
    name: String,
    path: String,
    is_dir: bool,
    size: u64,
}

fn valid_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn attachments_dir(app: &AppHandle, slug: &str) -> Result<PathBuf, String> {
    if !valid_slug(slug) {
        return Err(format!("invalid slug: {slug}"));
    }
    let dir = vault::vault_dir(app)?.join("attachments").join(slug);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn read_entries(dir: &Path) -> Result<Vec<FileEntry>, String> {
    let mut out = Vec::new();
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let meta = entry.metadata().map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().to_string();
        out.push(FileEntry {
            path: entry.path().to_string_lossy().to_string(),
            is_dir: meta.is_dir(),
            size: meta.len(),
            name,
        });
    }
    // directories first, then files, both alphabetical
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

#[tauri::command]
pub fn list_attachments(app: AppHandle, slug: String) -> Result<Vec<FileEntry>, String> {
    read_entries(&attachments_dir(&app, &slug)?)
}

#[tauri::command]
pub fn attach_files(app: AppHandle, slug: String, paths: Vec<String>) -> Result<u32, String> {
    let dir = attachments_dir(&app, &slug)?;
    let mut copied = 0u32;
    for p in paths {
        let src = PathBuf::from(&p);
        let Some(name) = src.file_name() else { continue };
        let mut dest = dir.join(name);
        // don't overwrite: suffix duplicates with (2), (3), ...
        let mut n = 2;
        while dest.exists() {
            let stem = src.file_stem().unwrap_or_default().to_string_lossy();
            let ext = src
                .extension()
                .map(|e| format!(".{}", e.to_string_lossy()))
                .unwrap_or_default();
            dest = dir.join(format!("{stem} ({n}){ext}"));
            n += 1;
        }
        fs::copy(&src, &dest).map_err(|e| format!("{p}: {e}"))?;
        copied += 1;
    }
    if copied > 0 {
        crate::events::log_event(&app, "attach_files", serde_json::json!({ "slug": slug, "count": copied }));
    }
    Ok(copied)
}

#[tauri::command]
pub fn remove_attachment(app: AppHandle, slug: String, name: String) -> Result<(), String> {
    if name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err("invalid file name".into());
    }
    let path = attachments_dir(&app, &slug)?.join(&name);
    if path.is_dir() {
        fs::remove_dir_all(path).map_err(|e| e.to_string())?;
    } else {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    crate::events::log_event(&app, "remove_attachment", serde_json::json!({ "slug": slug, "name": name }));
    Ok(())
}

#[tauri::command]
pub fn list_dir(path: String) -> Result<Vec<FileEntry>, String> {
    let dir = PathBuf::from(&path);
    if !dir.is_dir() {
        return Err(format!("not a directory: {path}"));
    }
    Ok(read_entries(&dir)?
        .into_iter()
        .filter(|e| e.name != ".git")
        .collect())
}
