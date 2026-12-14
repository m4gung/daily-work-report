use std::path::PathBuf;
use std::sync::Arc;

use tauri::State;

use crate::ai::{delete_api_key, generate_report_html, load_api_key, store_api_key};
use crate::automation::{
    delete_web_credentials, execute_automation_run, load_web_credentials, run_picker_session,
    store_web_credentials, validate_http_url,
};
use crate::database::Database;
use crate::email::{
    delete_email_password, load_email_password, send_report_via_smtp, store_email_password,
};
use crate::error::AppError;
use crate::export::export_report_to_file;
use crate::git::analyzer::{inspect_uncommitted_status, scan_commit_history};
use crate::git::client::{
    checkout_branch, clone_repository, create_branch, create_commit, delete_branch,
    discard_file_changes, get_commit_details, get_commit_file_diff, get_commit_graph,
    get_file_diff, get_workspace_status, manage_stash, stage_files, sync_remote, unstage_files,
    GitCommitDetails, GitGraphCommit, GitWorkspaceStatus,
};
use crate::git::{check_git_executable, discover_repositories, inspect_repository};
use crate::models::{
    AiProviderConfig, AppSettings, CommitQueryFilter, CommitRecord, DashboardSummary,
    DiscoverySummary, EmailAccount, EmailDeliveryLog, GenerateAiReportRequest,
    GenerateReportRequest, GitEnvironmentStatus, PickerSessionResult, ReportRecord, ReportTemplate,
    Repository, RepositoryUncommittedStatus, RunWebAutomationRequest, SaveAiProviderRequest,
    SaveEmailAccountRequest, SaveReportRequest, SaveWebProfileRequest, ScanCommitsResult,
    SendReportEmailRequest, WebAutomationProfile, WebAutomationRun,
};
use crate::security::canonicalize_existing_dir;
use crate::services::report_engine::build_deterministic_sections;

pub struct AppState {
    pub db: Arc<Database>,
    pub app_data_dir: PathBuf,
    pub resource_dir: Option<PathBuf>,
}

#[tauri::command]
pub async fn check_git_environment() -> Result<GitEnvironmentStatus, AppError> {
    tokio::task::spawn_blocking(check_git_executable)
        .await
        .map_err(|e| AppError::GitError(e.to_string()))
}

#[tauri::command]
pub async fn register_repository(
    state: State<'_, AppState>,
    path: String,
) -> Result<Repository, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let dir = canonicalize_existing_dir(&path)?;
        let snapshot = inspect_repository(&dir)?;
        db.insert_repository(snapshot)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn discover_and_register_repositories(
    state: State<'_, AppState>,
    root_path: String,
    max_depth: Option<usize>,
) -> Result<DiscoverySummary, AppError> {
    let db = Arc::clone(&state.db);
    let depth = max_depth.unwrap_or(4).min(8);

    tokio::task::spawn_blocking(move || {
        let root = canonicalize_existing_dir(&root_path)?;
        let discovered = discover_repositories(&root, depth);
        let discovered_count = discovered.len();

        let mut added = Vec::new();
        let mut skipped_existing_count = 0usize;
        let mut failed_paths = Vec::new();

        for repo_path in discovered {
            let path_str = repo_path.display().to_string();
            match db.has_repository_path(&path_str) {
                Ok(true) => {
                    skipped_existing_count += 1;
                    continue;
                }
                Ok(false) => {}
                Err(_) => {
                    failed_paths.push(path_str);
                    continue;
                }
            }

            match inspect_repository(&repo_path) {
                Ok(snapshot) => match db.insert_repository(snapshot) {
                    Ok(repo) => added.push(repo),
                    Err(AppError::DuplicateRepository(_)) => skipped_existing_count += 1,
                    Err(_) => failed_paths.push(path_str),
                },
                Err(_) => failed_paths.push(path_str),
            }
        }

        Ok(DiscoverySummary {
            root_path: root.display().to_string(),
            discovered_count,
            added_count: added.len(),
            skipped_existing_count,
            failed_paths,
            repositories: added,
        })
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn list_repositories(state: State<'_, AppState>) -> Result<Vec<Repository>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.list_repositories())
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn refresh_repository(
    state: State<'_, AppState>,
    id: String,
) -> Result<Repository, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || refresh_single(&db, &id))
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn refresh_all_repositories(
    state: State<'_, AppState>,
) -> Result<Vec<Repository>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repos = db.list_repositories()?;
        let mut updated = Vec::with_capacity(repos.len());
        for repo in repos {
            // Isolate failures so one broken repo never aborts the batch.
            match refresh_single(&db, &repo.id) {
                Ok(r) => updated.push(r),
                Err(_) => updated.push(repo),
            }
        }
        Ok(updated)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

fn refresh_single(db: &Database, id: &str) -> Result<Repository, AppError> {
    let repo = db.get_repository(id)?;
    let path = PathBuf::from(&repo.path);
    if !path.exists() {
        return db.mark_repository_unavailable(id, "Repository directory not found on disk");
    }

    match inspect_repository(&path) {
        Ok(snapshot) => db.update_repository_snapshot(id, snapshot),
        Err(err) => db.mark_repository_unavailable(id, &err.to_string()),
    }
}

#[tauri::command]
pub async fn toggle_repository_enabled(
    state: State<'_, AppState>,
    id: String,
    enabled: bool,
) -> Result<Repository, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.set_repository_enabled(&id, enabled))
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn remove_repository(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.delete_repository(&id))
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn get_dashboard_summary(
    state: State<'_, AppState>,
) -> Result<DashboardSummary, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.get_dashboard_summary())
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn get_app_settings(state: State<'_, AppState>) -> Result<AppSettings, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.get_settings())
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn update_app_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.update_settings(&settings))
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn scan_commits(
    state: State<'_, AppState>,
    repository_ids: Option<Vec<String>>,
    since_iso: Option<String>,
    until_iso: Option<String>,
    max_count: Option<usize>,
) -> Result<ScanCommitsResult, AppError> {
    let db = Arc::clone(&state.db);
    let limit = max_count.unwrap_or(300).min(2000);

    tokio::task::spawn_blocking(move || {
        let all_repos = db.list_repositories()?;
        let targets: Vec<Repository> = match repository_ids {
            Some(ids) if !ids.is_empty() => all_repos
                .into_iter()
                .filter(|r| ids.contains(&r.id))
                .collect(),
            _ => all_repos.into_iter().filter(|r| r.is_enabled).collect(),
        };

        let mut repositories_scanned = 0usize;
        let mut commits_indexed = 0usize;
        let mut failed_repositories = Vec::new();

        for repo in targets {
            let path = PathBuf::from(&repo.path);
            if !path.exists() {
                let _ = db.mark_repository_unavailable(&repo.id, "Directory not found on disk");
                failed_repositories.push(repo.name);
                continue;
            }

            match scan_commit_history(&path, since_iso.as_deref(), until_iso.as_deref(), limit) {
                Ok(parsed) => {
                    let count = db.upsert_commits(&repo.id, &parsed)?;
                    commits_indexed += count;
                    repositories_scanned += 1;
                }
                Err(err) => {
                    let _ = db.mark_repository_unavailable(&repo.id, &err.to_string());
                    failed_repositories.push(repo.name);
                }
            }
        }

        Ok(ScanCommitsResult {
            repositories_scanned,
            commits_indexed,
            failed_repositories,
        })
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn query_commits(
    state: State<'_, AppState>,
    filter: CommitQueryFilter,
) -> Result<Vec<CommitRecord>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.query_commits(&filter))
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn list_commit_authors(state: State<'_, AppState>) -> Result<Vec<String>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.list_commit_authors())
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn get_uncommitted_activities(
    state: State<'_, AppState>,
) -> Result<Vec<RepositoryUncommittedStatus>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repos = db
            .list_repositories()?
            .into_iter()
            .filter(|r| r.is_enabled)
            .collect::<Vec<_>>();

        let mut results = Vec::new();
        for repo in repos {
            let path = PathBuf::from(&repo.path);
            if !path.exists() {
                results.push(RepositoryUncommittedStatus {
                    repository_id: repo.id,
                    repository_name: repo.name,
                    repository_path: repo.path,
                    files: Vec::new(),
                    error: Some("Repository path not found".to_string()),
                });
                continue;
            }

            match inspect_uncommitted_status(&path) {
                Ok(files) => results.push(RepositoryUncommittedStatus {
                    repository_id: repo.id,
                    repository_name: repo.name,
                    repository_path: repo.path,
                    files,
                    error: None,
                }),
                Err(err) => results.push(RepositoryUncommittedStatus {
                    repository_id: repo.id,
                    repository_name: repo.name,
                    repository_path: repo.path,
                    files: Vec::new(),
                    error: Some(err.to_string()),
                }),
            }
        }
        Ok(results)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn list_report_templates(
    state: State<'_, AppState>,
) -> Result<Vec<ReportTemplate>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.list_report_templates())
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn generate_deterministic_report(
    state: State<'_, AppState>,
    request: GenerateReportRequest,
) -> Result<ReportRecord, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let templates = db.list_report_templates()?;
        let template = templates
            .iter()
            .find(|t| t.id == request.template_id)
            .cloned()
            .unwrap_or_else(|| templates[0].clone());

        let offset = match request.timezone.as_str() {
            "Asia/Makassar" | "Asia/Singapore" => "+08:00",
            "Asia/Jakarta" => "+07:00",
            "Asia/Jayapura" => "+09:00",
            _ => "Z",
        };

        let commits = db.query_commits(&CommitQueryFilter {
            repository_ids: request.repository_ids.clone(),
            author_query: request.author_query.clone(),
            start_date: Some(format!("{}T00:00:00{}", request.start_date, offset)),
            end_date: Some(format!("{}T23:59:59{}", request.end_date, offset)),
            date_mode: Some(request.date_mode.clone()),
            include_merges: Some(request.include_merges),
            limit: Some(500),
        })?;

        let report_id = uuid::Uuid::new_v4().to_string();
        let (sections, activities, html) = build_deterministic_sections(
            &report_id,
            &template.template_type,
            &request.language,
            &request.start_date,
            &request.end_date,
            &commits,
        );

        let title = request
            .title
            .filter(|t| !t.trim().is_empty())
            .unwrap_or_else(|| {
                if request.start_date == request.end_date {
                    format!("Daily Work Report ({})", request.start_date)
                } else {
                    format!(
                        "Work Report ({} to {})",
                        request.start_date, request.end_date
                    )
                }
            });

        db.create_report(
            &report_id,
            &title,
            &template.id,
            &request.language,
            &request.style,
            &html,
            &sections,
            &activities,
        )
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn list_reports(
    state: State<'_, AppState>,
    status_filter: Option<String>,
) -> Result<Vec<ReportRecord>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.list_reports(status_filter.as_deref()))
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn get_report(
    state: State<'_, AppState>,
    id: String,
) -> Result<ReportRecord, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.get_report(&id))
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn save_report(
    state: State<'_, AppState>,
    request: SaveReportRequest,
) -> Result<ReportRecord, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        db.save_report(
            &request.id,
            &request.title,
            &request.status,
            request.edited_content_json.as_deref(),
            &request.sections,
            &request.activities,
        )
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn duplicate_report(
    state: State<'_, AppState>,
    id: String,
) -> Result<ReportRecord, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.duplicate_report(&id))
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn delete_report(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.delete_report(&id))
        .await
        .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn list_ai_providers(
    state: State<'_, AppState>,
) -> Result<Vec<AiProviderConfig>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.list_ai_providers())
        .await
        .map_err(|e| AppError::AiError(e.to_string()))?
}

#[tauri::command]
pub async fn save_ai_provider(
    state: State<'_, AppState>,
    request: SaveAiProviderRequest,
) -> Result<AiProviderConfig, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let mut config = db.upsert_ai_provider(&request)?;
        if let Some(key) = request.api_key.as_deref().map(str::trim).filter(|k| !k.is_empty()) {
            store_api_key(&config.id, key)?;
            config.has_api_key = true;
        }
        Ok(config)
    })
    .await
    .map_err(|e| AppError::AiError(e.to_string()))?
}

#[tauri::command]
pub async fn delete_ai_provider(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        db.delete_ai_provider(&id)?;
        let _ = delete_api_key(&id);
        Ok(())
    })
    .await
    .map_err(|e| AppError::AiError(e.to_string()))?
}

#[tauri::command]
pub async fn generate_ai_report(
    state: State<'_, AppState>,
    request: GenerateAiReportRequest,
) -> Result<ReportRecord, AppError> {
    let db = Arc::clone(&state.db);
    let req_query = request.clone();

    let (config, api_key, template, commits) = tokio::task::spawn_blocking(move || {
        let config = db.get_ai_provider(&req_query.provider_id)?;
        let api_key = load_api_key(&config.id)?;
        let templates = db.list_report_templates()?;
        let template = templates
            .iter()
            .find(|t| t.id == req_query.template_id)
            .cloned()
            .unwrap_or_else(|| templates[0].clone());

        let offset = match req_query.timezone.as_str() {
            "Asia/Makassar" | "Asia/Singapore" => "+08:00",
            "Asia/Jakarta" => "+07:00",
            "Asia/Jayapura" => "+09:00",
            _ => "Z",
        };

        let commits = db.query_commits(&CommitQueryFilter {
            repository_ids: req_query.repository_ids.clone(),
            author_query: req_query.author_query.clone(),
            start_date: Some(format!("{}T00:00:00{}", req_query.start_date, offset)),
            end_date: Some(format!("{}T23:59:59{}", req_query.end_date, offset)),
            date_mode: Some(req_query.date_mode.clone()),
            include_merges: Some(req_query.include_merges),
            limit: Some(300),
        })?;

        Ok::<_, AppError>((config, api_key, template, commits))
    })
    .await
    .map_err(|e| AppError::AiError(e.to_string()))??;

    let html = generate_report_html(
        &config,
        api_key.as_deref(),
        &template.template_type,
        &request.language,
        &request.style,
        &request.start_date,
        &request.end_date,
        &commits,
    )
    .await?;

    let db2 = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let report_id = uuid::Uuid::new_v4().to_string();
        let (_, activities, _) = build_deterministic_sections(
            &report_id,
            &template.template_type,
            &request.language,
            &request.start_date,
            &request.end_date,
            &commits,
        );

        let title = request
            .title
            .filter(|t| !t.trim().is_empty())
            .unwrap_or_else(|| {
                if request.start_date == request.end_date {
                    format!("AI Work Report ({})", request.start_date)
                } else {
                    format!(
                        "AI Work Report ({} to {})",
                        request.start_date, request.end_date
                    )
                }
            });

        db2.create_report(
            &report_id,
            &title,
            &template.id,
            &request.language,
            &request.style,
            &html,
            &[],
            &activities,
        )
    })
    .await
    .map_err(|e| AppError::AiError(e.to_string()))?
}

#[tauri::command]
pub async fn export_report(
    state: State<'_, AppState>,
    report_id: String,
    format: String,
    target_path: String,
) -> Result<String, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let trimmed = target_path.trim();
        if trimmed.is_empty() {
            return Err(AppError::InvalidPath("Export path cannot be empty".to_string()));
        }
        let report = db.get_report(&report_id)?;
        let path = PathBuf::from(trimmed);
        export_report_to_file(&report, &format, &path)?;
        Ok(path.display().to_string())
    })
    .await
    .map_err(|e| AppError::ExportError(e.to_string()))?
}

#[tauri::command]
pub async fn list_email_accounts(
    state: State<'_, AppState>,
) -> Result<Vec<EmailAccount>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.list_email_accounts())
        .await
        .map_err(|e| AppError::EmailError(e.to_string()))?
}

#[tauri::command]
pub async fn save_email_account(
    state: State<'_, AppState>,
    request: SaveEmailAccountRequest,
) -> Result<EmailAccount, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let mut account = db.upsert_email_account(&request)?;
        if let Some(pwd) = request.password.as_deref().filter(|p| !p.is_empty()) {
            store_email_password(&account.id, pwd)?;
            account.has_password = true;
        }
        Ok(account)
    })
    .await
    .map_err(|e| AppError::EmailError(e.to_string()))?
}

#[tauri::command]
pub async fn delete_email_account(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        db.delete_email_account(&id)?;
        let _ = delete_email_password(&id);
        Ok(())
    })
    .await
    .map_err(|e| AppError::EmailError(e.to_string()))?
}

#[tauri::command]
pub async fn send_report_email(
    state: State<'_, AppState>,
    request: SendReportEmailRequest,
) -> Result<EmailDeliveryLog, AppError> {
    let db = Arc::clone(&state.db);
    let account_id = request.account_id.clone();
    let report_id = request.report_id.clone();

    let (account, password, report) = tokio::task::spawn_blocking(move || {
        let account = db.get_email_account(&account_id)?;
        let password = load_email_password(&account.id)?
            .ok_or_else(|| AppError::EmailError("No password stored for this email account".to_string()))?;
        let report = db.get_report(&report_id)?;
        Ok::<_, AppError>((account, password, report))
    })
    .await
    .map_err(|e| AppError::EmailError(e.to_string()))??;

    let recipients_json = serde_json::json!({
        "to": request.to,
        "cc": request.cc,
        "bcc": request.bcc
    })
    .to_string();

    let send_result = send_report_via_smtp(&account, &password, &report, &request).await;

    let db2 = Arc::clone(&state.db);
    let log_subject = request.subject.clone();
    let log_report_id = request.report_id.clone();
    let log_account_id = request.account_id.clone();

    match send_result {
        Ok(()) => tokio::task::spawn_blocking(move || {
            db2.record_email_delivery_log(
                &log_report_id,
                Some(&log_account_id),
                &recipients_json,
                &log_subject,
                "sent",
                None,
            )
        })
        .await
        .map_err(|e| AppError::EmailError(e.to_string()))?,
        Err(err) => {
            let err_str = err.to_string();
            let _ = tokio::task::spawn_blocking(move || {
                db2.record_email_delivery_log(
                    &log_report_id,
                    Some(&log_account_id),
                    &recipients_json,
                    &log_subject,
                    "failed",
                    Some(&err_str),
                )
            })
            .await;
            Err(err)
        }
    }
}

#[tauri::command]
pub async fn list_email_delivery_logs(
    state: State<'_, AppState>,
    report_id: Option<String>,
) -> Result<Vec<EmailDeliveryLog>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.list_email_delivery_logs(report_id.as_deref()))
        .await
        .map_err(|e| AppError::EmailError(e.to_string()))?
}

#[tauri::command]
pub async fn list_web_profiles(
    state: State<'_, AppState>,
) -> Result<Vec<WebAutomationProfile>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.list_web_profiles())
        .await
        .map_err(|e| AppError::AutomationError(e.to_string()))?
}

#[tauri::command]
pub async fn save_web_profile(
    state: State<'_, AppState>,
    request: SaveWebProfileRequest,
) -> Result<WebAutomationProfile, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        validate_http_url(&request.target_url)?;
        let mut profile = db.upsert_web_profile(&request)?;
        if let Some(username) = request
            .login_username
            .as_deref()
            .map(str::trim)
            .filter(|u| !u.is_empty())
        {
            let pwd = match request.login_password.as_deref().filter(|p| !p.is_empty()) {
                Some(p) => Some(p.to_string()),
                None => load_web_credentials(&profile.id)
                    .ok()
                    .flatten()
                    .map(|c| c.password),
            };
            if let Some(password) = pwd {
                store_web_credentials(&profile.id, username, &password)?;
                profile.has_login_credentials = true;
                profile.login_username = Some(username.to_string());
            }
        }
        Ok(profile)
    })
    .await
    .map_err(|e| AppError::AutomationError(e.to_string()))?
}

#[tauri::command]
pub async fn delete_web_profile(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        db.delete_web_profile(&id)?;
        let _ = delete_web_credentials(&id);
        Ok(())
    })
    .await
    .map_err(|e| AppError::AutomationError(e.to_string()))?
}

#[tauri::command]
pub async fn open_web_profile_browser(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PickerSessionResult, AppError> {
    let db = Arc::clone(&state.db);
    let data_dir = state.app_data_dir.clone();
    let res_dir = state.resource_dir.clone();
    tokio::task::spawn_blocking(move || {
        let profile = db.get_web_profile(&profile_id)?;
        let picked_selectors = run_picker_session(&data_dir, res_dir.as_deref(), &profile)?;
        Ok(PickerSessionResult { picked_selectors })
    })
    .await
    .map_err(|e| AppError::AutomationError(e.to_string()))?
}

#[tauri::command]
pub async fn run_web_automation(
    state: State<'_, AppState>,
    request: RunWebAutomationRequest,
) -> Result<WebAutomationRun, AppError> {
    let db = Arc::clone(&state.db);
    let data_dir = state.app_data_dir.clone();
    let res_dir = state.resource_dir.clone();
    tokio::task::spawn_blocking(move || {
        let profile = db.get_web_profile(&request.profile_id)?;
        let report = db.get_report(&request.report_id)?;

        match execute_automation_run(
            &data_dir,
            res_dir.as_deref(),
            &profile,
            &report,
            request.confirmed,
        ) {
            Ok(status) => db.record_web_automation_run(
                &profile.id,
                Some(&report.id),
                &status,
                None,
            ),
            Err(err) => {
                let err_msg = err.to_string();
                let _ = db.record_web_automation_run(
                    &profile.id,
                    Some(&report.id),
                    "failed",
                    Some(&err_msg),
                );
                Err(err)
            }
        }
    })
    .await
    .map_err(|e| AppError::AutomationError(e.to_string()))?
}

#[tauri::command]
pub async fn list_web_automation_runs(
    state: State<'_, AppState>,
) -> Result<Vec<WebAutomationRun>, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.list_web_automation_runs())
        .await
        .map_err(|e| AppError::AutomationError(e.to_string()))?
}

#[tauri::command]
pub async fn clone_git_repository(
    state: State<'_, AppState>,
    url: String,
    target_dir: String,
) -> Result<Repository, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let target = PathBuf::from(target_dir.trim());
        clone_repository(&url, &target)?;
        let dir = canonicalize_existing_dir(&target.display().to_string())?;
        let snapshot = inspect_repository(&dir)?;
        db.insert_repository(snapshot)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn get_git_workspace_status(
    state: State<'_, AppState>,
    repository_id: String,
) -> Result<GitWorkspaceStatus, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        get_workspace_status(&PathBuf::from(&repo.path))
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn get_git_file_diff(
    state: State<'_, AppState>,
    repository_id: String,
    file_path: String,
    staged: bool,
) -> Result<String, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        get_file_diff(&PathBuf::from(&repo.path), &file_path, staged)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn git_stage_files(
    state: State<'_, AppState>,
    repository_id: String,
    paths: Vec<String>,
    all: bool,
) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        stage_files(&PathBuf::from(&repo.path), &paths, all)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn git_unstage_files(
    state: State<'_, AppState>,
    repository_id: String,
    paths: Vec<String>,
    all: bool,
) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        unstage_files(&PathBuf::from(&repo.path), &paths, all)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn git_discard_file(
    state: State<'_, AppState>,
    repository_id: String,
    file_path: String,
    is_untracked: bool,
    confirmed: bool,
) -> Result<(), AppError> {
    if !confirmed {
        return Err(AppError::GitError(
            "Explicit confirmation is required before discarding changes".to_string(),
        ));
    }
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        discard_file_changes(&PathBuf::from(&repo.path), &file_path, is_untracked)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn git_commit(
    state: State<'_, AppState>,
    repository_id: String,
    message: String,
    amend: bool,
) -> Result<String, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        let out = create_commit(&PathBuf::from(&repo.path), &message, amend)?;
        if let Ok(snapshot) = inspect_repository(&PathBuf::from(&repo.path)) {
            let _ = db.update_repository_snapshot(&repo.id, snapshot);
        }
        Ok(out)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn git_create_branch(
    state: State<'_, AppState>,
    repository_id: String,
    name: String,
    checkout: bool,
) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        create_branch(&PathBuf::from(&repo.path), &name, checkout)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn git_checkout_branch(
    state: State<'_, AppState>,
    repository_id: String,
    name: String,
) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        checkout_branch(&PathBuf::from(&repo.path), &name)?;
        if let Ok(snapshot) = inspect_repository(&PathBuf::from(&repo.path)) {
            let _ = db.update_repository_snapshot(&repo.id, snapshot);
        }
        Ok(())
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn git_delete_branch(
    state: State<'_, AppState>,
    repository_id: String,
    name: String,
    force: bool,
    confirmed: bool,
) -> Result<(), AppError> {
    if !confirmed {
        return Err(AppError::GitError(
            "Explicit confirmation is required before deleting a branch".to_string(),
        ));
    }
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        delete_branch(&PathBuf::from(&repo.path), &name, force)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn git_sync_remote(
    state: State<'_, AppState>,
    repository_id: String,
    action: String,
) -> Result<String, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        sync_remote(&PathBuf::from(&repo.path), &action)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn git_manage_stash(
    state: State<'_, AppState>,
    repository_id: String,
    action: String,
    message: Option<String>,
    stash_ref: Option<String>,
    include_untracked: bool,
) -> Result<String, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        manage_stash(
            &PathBuf::from(&repo.path),
            &action,
            message.as_deref(),
            stash_ref.as_deref(),
            include_untracked,
        )
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn get_git_commit_graph(
    state: State<'_, AppState>,
    repository_id: String,
    limit: Option<usize>,
    search: Option<String>,
) -> Result<Vec<GitGraphCommit>, AppError> {
    let db = Arc::clone(&state.db);
    let max_items = limit.unwrap_or(150).min(500);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        get_commit_graph(&PathBuf::from(&repo.path), max_items, search.as_deref())
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn get_git_commit_details(
    state: State<'_, AppState>,
    repository_id: String,
    commit_hash: String,
) -> Result<GitCommitDetails, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        get_commit_details(&PathBuf::from(&repo.path), &commit_hash)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn get_git_commit_file_diff(
    state: State<'_, AppState>,
    repository_id: String,
    commit_hash: String,
    file_path: String,
) -> Result<String, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        get_commit_file_diff(&PathBuf::from(&repo.path), &commit_hash, &file_path)
    })
    .await
    .map_err(|e| AppError::GitError(e.to_string()))?
}

#[tauri::command]
pub async fn update_repository_alias(
    state: State<'_, AppState>,
    id: String,
    alias: Option<String>,
) -> Result<Repository, AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || db.update_repository_alias(&id, alias.as_deref()))
        .await
        .map_err(|e| AppError::InvalidPath(e.to_string()))?
}

fn resolve_repo_target_path(
    repo_path: &str,
    relative_file_path: Option<&str>,
) -> Result<PathBuf, AppError> {
    let root = crate::security::canonicalize_existing_dir(repo_path)?;
    let Some(rel) = relative_file_path.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(root);
    };

    let candidate = root.join(rel);
    let canonical_target = std::fs::canonicalize(&candidate)
        .map_err(|e| AppError::InvalidPath(format!("Target file does not exist: {e}")))?;

    if !canonical_target.starts_with(&root) {
        return Err(AppError::InvalidPath(
            "Target file must stay inside the repository directory".to_string(),
        ));
    }
    Ok(canonical_target)
}

fn find_cli_binary(bin_name: &str) -> Option<PathBuf> {
    let direct = PathBuf::from(bin_name);
    if direct.is_absolute() && direct.exists() {
        return Some(direct);
    }

    let extra_dirs = [
        "/opt/homebrew/bin",
        "/usr/local/bin",
        "/usr/bin",
        "/Applications/Visual Studio Code.app/Contents/Resources/app/bin",
        "/Applications/Cursor.app/Contents/Resources/app/bin",
    ];
    for dir in extra_dirs {
        let candidate = PathBuf::from(dir).join(bin_name);
        if candidate.exists() {
            return Some(candidate);
        }
    }

    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join(bin_name);
            if candidate.exists() {
                return Some(candidate);
            }
        }
    }
    None
}

#[tauri::command]
pub async fn open_repository_in_terminal(
    state: State<'_, AppState>,
    repository_id: String,
) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        let settings = db.get_settings()?;
        let target = resolve_repo_target_path(&repo.path, None)?;

        #[cfg(target_os = "macos")]
        {
            let app_name = match settings.default_terminal.as_str() {
                "iterm2" => "iTerm",
                "warp" => "Warp",
                "ghostty" => "Ghostty",
                _ => "Terminal",
            };
            let status = std::process::Command::new("open")
                .arg("-a")
                .arg(app_name)
                .arg(&target)
                .status()
                .map_err(|e| AppError::InvalidPath(format!("Failed to launch {app_name}: {e}")))?;
            if !status.success() {
                return Err(AppError::InvalidPath(format!(
                    "Could not open {app_name} at {}",
                    target.display()
                )));
            }
            return Ok(());
        }

        #[cfg(target_os = "windows")]
        {
            std::process::Command::new("cmd")
                .args(["/C", "start", ""])
                .current_dir(&target)
                .spawn()
                .map_err(|e| AppError::InvalidPath(format!("Failed to launch terminal: {e}")))?;
            return Ok(());
        }

        #[cfg(all(unix, not(target_os = "macos")))]
        {
            for (cmd, args) in [
                ("x-terminal-emulator", vec![]),
                ("gnome-terminal", vec!["--working-directory"]),
                ("konsole", vec!["--workdir"]),
            ] {
                if let Some(bin) = find_cli_binary(cmd) {
                    let mut c = std::process::Command::new(bin);
                    for a in args {
                        c.arg(a);
                    }
                    c.arg(&target);
                    if c.spawn().is_ok() {
                        return Ok(());
                    }
                }
            }
            Err(AppError::InvalidPath(
                "No supported terminal emulator found".to_string(),
            ))
        }
    })
    .await
    .map_err(|e| AppError::InvalidPath(e.to_string()))?
}

#[tauri::command]
pub async fn open_repository_in_editor(
    state: State<'_, AppState>,
    repository_id: String,
    relative_file_path: Option<String>,
) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        let settings = db.get_settings()?;
        let target = resolve_repo_target_path(&repo.path, relative_file_path.as_deref())?;

        if settings.default_editor == "custom" {
            let custom = settings.custom_editor_command.trim();
            if custom.is_empty() {
                return Err(AppError::InvalidPath(
                    "Custom editor command is empty. Configure it in Settings.".to_string(),
                ));
            }
            let mut parts = custom.split_whitespace();
            let cmd = parts.next().unwrap();
            let bin = find_cli_binary(cmd).unwrap_or_else(|| PathBuf::from(cmd));
            let mut command = std::process::Command::new(bin);
            for arg in parts {
                command.arg(arg);
            }
            command
                .arg(&target)
                .spawn()
                .map_err(|e| AppError::InvalidPath(format!("Failed to launch '{custom}': {e}")))?;
            return Ok(());
        }

        let (cli_bin, mac_app) = match settings.default_editor.as_str() {
            "cursor" => ("cursor", "Cursor"),
            "zed" => ("zed", "Zed"),
            "sublime" => ("subl", "Sublime Text"),
            "windsurf" => ("windsurf", "Windsurf"),
            _ => ("code", "Visual Studio Code"),
        };

        if let Some(bin) = find_cli_binary(cli_bin) {
            if std::process::Command::new(bin).arg(&target).spawn().is_ok() {
                return Ok(());
            }
        }

        #[cfg(target_os = "macos")]
        {
            let status = std::process::Command::new("open")
                .arg("-a")
                .arg(mac_app)
                .arg(&target)
                .status()
                .map_err(|e| AppError::InvalidPath(format!("Failed to launch {mac_app}: {e}")))?;
            if !status.success() {
                return Err(AppError::InvalidPath(format!(
                    "Could not open {mac_app}. Ensure it is installed or set a custom command in Settings."
                )));
            }
            return Ok(());
        }

        #[cfg(not(target_os = "macos"))]
        {
            Err(AppError::InvalidPath(format!(
                "Could not find '{cli_bin}' in PATH. Install the CLI or set a custom editor command in Settings."
            )))
        }
    })
    .await
    .map_err(|e| AppError::InvalidPath(e.to_string()))?
}

#[tauri::command]
pub async fn reveal_repository_in_file_manager(
    state: State<'_, AppState>,
    repository_id: String,
) -> Result<(), AppError> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let repo = db.get_repository(&repository_id)?;
        let target = resolve_repo_target_path(&repo.path, None)?;

        #[cfg(target_os = "macos")]
        let cmd = "open";
        #[cfg(target_os = "windows")]
        let cmd = "explorer";
        #[cfg(all(unix, not(target_os = "macos")))]
        let cmd = "xdg-open";

        std::process::Command::new(cmd)
            .arg(&target)
            .spawn()
            .map_err(|e| AppError::InvalidPath(format!("Failed to reveal folder: {e}")))?;
        Ok(())
    })
    .await
    .map_err(|e| AppError::InvalidPath(e.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_repo_target_path_and_blocks_traversal() {
        let dir = tempfile::tempdir().expect("tempdir");
        let file_path = dir.path().join("README.md");
        std::fs::write(&file_path, "hello").expect("write file");

        let root = resolve_repo_target_path(dir.path().to_str().unwrap(), None).unwrap();
        assert!(root.is_dir());

        let resolved_file =
            resolve_repo_target_path(dir.path().to_str().unwrap(), Some("README.md")).unwrap();
        assert_eq!(resolved_file.file_name().unwrap(), "README.md");

        let err = resolve_repo_target_path(dir.path().to_str().unwrap(), Some("../etc/passwd"))
            .unwrap_err();
        assert!(err.to_string().contains("Invalid path"));
    }
}
