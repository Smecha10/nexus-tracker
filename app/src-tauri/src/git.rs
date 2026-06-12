//! Git operations for project repos.

use std::process::Command;
use tauri::AppHandle;

#[tauri::command]
pub fn git_clone(app: AppHandle, repo: String, dest: String) -> Result<String, String> {
    if !(repo.starts_with("https://") || repo.starts_with("git@")) {
        return Err("Repo URL must start with https:// or git@".into());
    }
    let mut cmd = Command::new("git");
    cmd.args(["clone", &repo, &dest]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd.output().map_err(|e| format!("failed to run git: {e}"))?;
    let text = format!(
        "{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    if out.status.success() {
        crate::events::log_event(&app, "git_clone", serde_json::json!({ "repo": repo, "dest": dest }));
        Ok(text)
    } else {
        Err(text)
    }
}
