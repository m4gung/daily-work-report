use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitEnvironmentStatus {
    pub available: bool,
    pub version: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Repository {
    pub id: String,
    pub name: String,
    pub alias: Option<String>,
    pub path: String,
    pub current_branch: Option<String>,
    pub is_detached_head: bool,
    pub is_worktree: bool,
    pub remote_count: i64,
    pub last_commit_hash: Option<String>,
    pub last_commit_message: Option<String>,
    pub last_commit_date: Option<String>,
    pub health_status: String,
    pub status_message: Option<String>,
    pub is_enabled: bool,
    pub last_scanned_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryScan {
    pub id: String,
    pub repository_id: String,
    pub status: String,
    pub commits_found: i64,
    pub error_message: Option<String>,
    pub started_at: String,
    pub completed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoverySummary {
    pub root_path: String,
    pub discovered_count: usize,
    pub added_count: usize,
    pub skipped_existing_count: usize,
    pub failed_paths: Vec<String>,
    pub repositories: Vec<Repository>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardSummary {
    pub total_repositories: usize,
    pub enabled_repositories: usize,
    pub healthy_repositories: usize,
    pub unavailable_repositories: usize,
    pub total_commits_stored: usize,
    pub recent_scans: Vec<RepositoryScanWithRepo>,
    pub recent_commits: Vec<CommitRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryScanWithRepo {
    pub id: String,
    pub repository_id: String,
    pub repository_name: String,
    pub status: String,
    pub commits_found: i64,
    pub error_message: Option<String>,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub timezone: String,
    pub theme: String,
    pub git_date_mode: String,
    pub default_report_language: String,
    pub default_editor: String,
    pub custom_editor_command: String,
    pub default_terminal: String,
    pub accent_theme: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitFileRecord {
    pub id: String,
    pub commit_id: String,
    pub file_path: String,
    pub change_status: String,
    pub insertions: i64,
    pub deletions: i64,
    pub is_binary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitRecord {
    pub id: String,
    pub repository_id: String,
    pub repository_name: String,
    pub commit_hash: String,
    pub short_hash: String,
    pub message: String,
    pub author_name: String,
    pub author_email: String,
    pub author_date: String,
    pub committer_date: String,
    pub branch_name: Option<String>,
    pub parent_hashes: Vec<String>,
    pub is_merge: bool,
    pub insertions: i64,
    pub deletions: i64,
    pub files: Vec<CommitFileRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitQueryFilter {
    pub repository_ids: Option<Vec<String>>,
    pub author_query: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub date_mode: Option<String>,
    pub include_merges: Option<bool>,
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanCommitsResult {
    pub repositories_scanned: usize,
    pub commits_indexed: usize,
    pub failed_repositories: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UncommittedFile {
    pub file_path: String,
    pub index_status: String,
    pub worktree_status: String,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryUncommittedStatus {
    pub repository_id: String,
    pub repository_name: String,
    pub repository_path: String,
    pub files: Vec<UncommittedFile>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportTemplate {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub template_type: String,
    pub schema_json: String,
    pub is_system: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportSection {
    pub id: String,
    pub report_id: String,
    pub repository_id: Option<String>,
    pub section_key: String,
    pub title: String,
    pub content: String,
    pub sort_order: i64,
    pub is_manually_edited: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportActivity {
    pub id: String,
    pub report_id: String,
    pub section_id: Option<String>,
    pub repository_id: Option<String>,
    pub repository_name: Option<String>,
    pub source_type: String,
    pub source_ref_id: Option<String>,
    pub category: String,
    pub description: String,
    pub is_included: bool,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportRecord {
    pub id: String,
    pub title: String,
    pub period_id: Option<String>,
    pub template_id: Option<String>,
    pub status: String,
    pub generated_content_json: Option<String>,
    pub edited_content_json: Option<String>,
    pub language: String,
    pub style: String,
    pub created_at: String,
    pub updated_at: String,
    pub sections: Vec<ReportSection>,
    pub activities: Vec<ReportActivity>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiProviderConfig {
    pub id: String,
    pub name: String,
    pub provider_type: String,
    pub api_endpoint: String,
    pub model: String,
    pub temperature: f64,
    pub max_tokens: i64,
    pub is_default: bool,
    pub allow_diff_upload: bool,
    pub has_api_key: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveAiProviderRequest {
    pub id: Option<String>,
    pub name: String,
    pub provider_type: String,
    pub api_endpoint: String,
    pub model: String,
    pub temperature: f64,
    pub max_tokens: i64,
    pub is_default: bool,
    pub allow_diff_upload: bool,
    pub api_key: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateAiReportRequest {
    pub provider_id: String,
    pub title: Option<String>,
    pub template_id: String,
    pub language: String,
    pub style: String,
    pub start_date: String,
    pub end_date: String,
    pub timezone: String,
    pub date_mode: String,
    pub repository_ids: Option<Vec<String>>,
    pub author_query: Option<String>,
    pub include_merges: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmailAccount {
    pub id: String,
    pub provider: String,
    pub display_name: String,
    pub email_address: String,
    pub smtp_host: Option<String>,
    pub smtp_port: Option<i64>,
    pub is_default: bool,
    pub has_password: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveEmailAccountRequest {
    pub id: Option<String>,
    pub provider: String,
    pub display_name: String,
    pub email_address: String,
    pub smtp_host: String,
    pub smtp_port: i64,
    pub is_default: bool,
    pub password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmailDeliveryLog {
    pub id: String,
    pub report_id: String,
    pub account_id: Option<String>,
    pub recipients_json: String,
    pub subject: String,
    pub status: String,
    pub error_message: Option<String>,
    pub sent_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendReportEmailRequest {
    pub report_id: String,
    pub account_id: String,
    pub to: Vec<String>,
    pub cc: Vec<String>,
    pub bcc: Vec<String>,
    pub subject: String,
    pub html_body: String,
    pub attach_pdf: bool,
    pub confirmed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebAutomationFieldMapping {
    pub id: String,
    pub profile_id: String,
    pub source_field: String,
    pub target_selector: String,
    pub action_type: String,
    pub static_value: Option<String>,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebAutomationProfile {
    pub id: String,
    pub name: String,
    pub target_url: String,
    pub browser_profile_key: String,
    pub submit_mode: String,
    pub submit_selector: Option<String>,
    pub login_check_selector: Option<String>,
    pub is_enabled: bool,
    pub has_login_credentials: bool,
    pub login_username: Option<String>,
    pub mappings: Vec<WebAutomationFieldMapping>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveWebProfileRequest {
    pub id: Option<String>,
    pub name: String,
    pub target_url: String,
    pub browser_profile_key: String,
    pub submit_mode: String,
    pub submit_selector: Option<String>,
    pub login_check_selector: Option<String>,
    pub is_enabled: bool,
    pub login_username: Option<String>,
    pub login_password: Option<String>,
    pub mappings: Vec<WebAutomationFieldMapping>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebAutomationRun {
    pub id: String,
    pub profile_id: String,
    pub report_id: Option<String>,
    pub status: String,
    pub error_message: Option<String>,
    pub started_at: String,
    pub completed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunWebAutomationRequest {
    pub profile_id: String,
    pub report_id: String,
    pub confirmed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PickerSessionResult {
    pub picked_selectors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateReportRequest {
    pub title: Option<String>,
    pub template_id: String,
    pub language: String,
    pub style: String,
    pub start_date: String,
    pub end_date: String,
    pub timezone: String,
    pub date_mode: String,
    pub repository_ids: Option<Vec<String>>,
    pub author_query: Option<String>,
    pub include_merges: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveReportRequest {
    pub id: String,
    pub title: String,
    pub status: String,
    pub edited_content_json: Option<String>,
    pub sections: Vec<ReportSection>,
    pub activities: Vec<ReportActivity>,
}
