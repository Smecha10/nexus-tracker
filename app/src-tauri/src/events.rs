//! Activity journal: every mutation (user action in the app, or agent action
//! via the MCP server) is appended to vault/events.jsonl so any agent can stay
//! informed. If an agent webhook URL is configured, events are also POSTed to
//! it immediately (fire-and-forget).

use crate::vault;
use std::fs::OpenOptions;
use std::io::Write;
use tauri::AppHandle;

pub fn log_event(app: &AppHandle, action: &str, detail: serde_json::Value) {
    let Ok(dir) = vault::vault_dir(app) else { return };
    let event = serde_json::json!({
        "ts": chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
        "actor": "user",
        "action": action,
        "detail": detail,
    });

    if let Ok(mut f) = OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("events.jsonl"))
    {
        let _ = writeln!(f, "{event}");
    }

    // push to the agent's webhook if configured
    let settings = vault::read_settings(app);
    if let Some(url) = settings.agent_webhook_url.filter(|u| !u.is_empty()) {
        std::thread::spawn(move || {
            let _ = ureq::post(&url)
                .timeout(std::time::Duration::from_secs(5))
                .send_json(event);
        });
    }
}

#[tauri::command]
pub fn get_recent_events(app: AppHandle, limit: Option<usize>) -> Result<Vec<serde_json::Value>, String> {
    let path = vault::vault_dir(&app)?.join("events.jsonl");
    if !path.exists() {
        return Ok(Vec::new());
    }
    let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    let limit = limit.unwrap_or(50);
    Ok(text
        .lines()
        .rev()
        .take(limit)
        .filter_map(|l| serde_json::from_str(l).ok())
        .collect())
}
