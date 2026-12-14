pub mod ai;
pub mod automation;
pub mod commands;
pub mod database;
pub mod email;
pub mod error;
pub mod export;
pub mod git;
pub mod models;
pub mod security;
pub mod services;

use std::sync::Arc;
use tauri::Manager;

use commands::{
    check_git_environment, clone_git_repository, delete_ai_provider, delete_email_account,
    delete_report, delete_web_profile, discover_and_register_repositories, duplicate_report,
    export_report, generate_ai_report, generate_deterministic_report, get_app_settings,
    get_dashboard_summary, get_git_commit_details, get_git_commit_file_diff, get_git_commit_graph,
    get_git_file_diff, get_git_workspace_status, get_report, get_uncommitted_activities, git_checkout_branch, git_commit, git_create_branch,
    git_delete_branch, git_discard_file, git_manage_stash, git_stage_files, git_sync_remote,
    git_unstage_files, list_ai_providers, list_commit_authors, list_email_accounts,
    list_email_delivery_logs, list_report_templates, list_reports, list_repositories,
    list_web_automation_runs, list_web_profiles, open_repository_in_editor,
    open_repository_in_terminal, open_web_profile_browser, query_commits,
    refresh_all_repositories, refresh_repository, register_repository, remove_repository,
    reveal_repository_in_file_manager, run_web_automation, save_ai_provider, save_email_account,
    save_report, save_web_profile, scan_commits, send_report_email, toggle_repository_enabled,
    update_app_settings, update_repository_alias, AppState,
};
use database::Database;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data directory");
            let db_path = app_data_dir.join("devreport.db");
            let db = Database::open(&db_path).expect("failed to initialize SQLite database");

            let resource_dir = app.path().resource_dir().ok();
            app.manage(AppState {
                db: Arc::new(db),
                app_data_dir,
                resource_dir,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            check_git_environment,
            register_repository,
            discover_and_register_repositories,
            list_repositories,
            refresh_repository,
            refresh_all_repositories,
            toggle_repository_enabled,
            remove_repository,
            get_dashboard_summary,
            get_app_settings,
            update_app_settings,
            scan_commits,
            query_commits,
            list_commit_authors,
            get_uncommitted_activities,
            list_report_templates,
            generate_deterministic_report,
            list_reports,
            get_report,
            save_report,
            duplicate_report,
            delete_report,
            list_ai_providers,
            save_ai_provider,
            delete_ai_provider,
            generate_ai_report,
            export_report,
            list_email_accounts,
            save_email_account,
            delete_email_account,
            send_report_email,
            list_email_delivery_logs,
            list_web_profiles,
            save_web_profile,
            delete_web_profile,
            open_web_profile_browser,
            run_web_automation,
            list_web_automation_runs,
            clone_git_repository,
            get_git_workspace_status,
            get_git_file_diff,
            git_stage_files,
            git_unstage_files,
            git_discard_file,
            git_commit,
            git_create_branch,
            git_checkout_branch,
            git_delete_branch,
            git_sync_remote,
            git_manage_stash,
            get_git_commit_graph,
            get_git_commit_details,
            get_git_commit_file_diff,
            update_repository_alias,
            open_repository_in_terminal,
            open_repository_in_editor,
            reveal_repository_in_file_manager,
        ])
        .run(tauri::generate_context!())
        .expect("error while running DevReport");
}
