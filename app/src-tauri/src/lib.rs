mod events;
mod files;
mod git;
mod pty;
mod vault;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(pty::PtyState::default())
        .invoke_handler(tauri::generate_handler![
            vault::get_vault_path,
            vault::set_vault_path,
            vault::get_settings,
            vault::set_agent_webhook,
            vault::list_entries,
            vault::write_entry,
            vault::delete_entry,
            events::get_recent_events,
            files::list_attachments,
            files::attach_files,
            files::remove_attachment,
            files::list_dir,
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            git::git_clone,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
