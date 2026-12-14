PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS repositories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    path TEXT NOT NULL UNIQUE,
    current_branch TEXT,
    is_detached_head INTEGER NOT NULL DEFAULT 0,
    is_worktree INTEGER NOT NULL DEFAULT 0,
    remote_count INTEGER NOT NULL DEFAULT 0,
    last_commit_hash TEXT,
    last_commit_message TEXT,
    last_commit_date TEXT,
    health_status TEXT NOT NULL DEFAULT 'unknown',
    status_message TEXT,
    is_enabled INTEGER NOT NULL DEFAULT 1,
    last_scanned_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_repositories_enabled ON repositories(is_enabled);
CREATE INDEX IF NOT EXISTS idx_repositories_health ON repositories(health_status);

CREATE TABLE IF NOT EXISTS repository_scans (
    id TEXT PRIMARY KEY,
    repository_id TEXT NOT NULL,
    status TEXT NOT NULL,
    commits_found INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    started_at TEXT NOT NULL,
    completed_at TEXT,
    FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_repository_scans_repo ON repository_scans(repository_id, started_at);

CREATE TABLE IF NOT EXISTS commits (
    id TEXT PRIMARY KEY,
    repository_id TEXT NOT NULL,
    commit_hash TEXT NOT NULL,
    short_hash TEXT NOT NULL,
    message TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_email TEXT NOT NULL,
    author_date TEXT NOT NULL,
    committer_date TEXT NOT NULL,
    branch_name TEXT,
    parent_hashes TEXT,
    is_merge INTEGER NOT NULL DEFAULT 0,
    insertions INTEGER NOT NULL DEFAULT 0,
    deletions INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    UNIQUE(repository_id, commit_hash),
    FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_commits_repo_date ON commits(repository_id, author_date);

CREATE TABLE IF NOT EXISTS commit_files (
    id TEXT PRIMARY KEY,
    commit_id TEXT NOT NULL,
    file_path TEXT NOT NULL,
    change_status TEXT NOT NULL,
    insertions INTEGER NOT NULL DEFAULT 0,
    deletions INTEGER NOT NULL DEFAULT 0,
    is_binary INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (commit_id) REFERENCES commits(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_commit_files_commit ON commit_files(commit_id);

CREATE TABLE IF NOT EXISTS report_periods (
    id TEXT PRIMARY KEY,
    preset TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    timezone TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS report_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    template_type TEXT NOT NULL,
    schema_json TEXT NOT NULL,
    is_system INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    period_id TEXT,
    template_id TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    generated_content_json TEXT,
    edited_content_json TEXT,
    language TEXT NOT NULL DEFAULT 'id',
    style TEXT NOT NULL DEFAULT 'formal',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (period_id) REFERENCES report_periods(id) ON DELETE SET NULL,
    FOREIGN KEY (template_id) REFERENCES report_templates(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, updated_at);

CREATE TABLE IF NOT EXISTS report_sections (
    id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL,
    repository_id TEXT,
    section_key TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_manually_edited INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE,
    FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS report_activities (
    id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL,
    section_id TEXT,
    repository_id TEXT,
    source_type TEXT NOT NULL DEFAULT 'git',
    source_ref_id TEXT,
    category TEXT NOT NULL DEFAULT 'Unclassified',
    description TEXT NOT NULL,
    is_included INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE,
    FOREIGN KEY (section_id) REFERENCES report_sections(id) ON DELETE CASCADE
);

-- Secrets are stored in OS keychain; this table holds non-secret metadata only.
CREATE TABLE IF NOT EXISTS ai_provider_configs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    provider_type TEXT NOT NULL,
    api_endpoint TEXT NOT NULL,
    model TEXT NOT NULL,
    temperature REAL NOT NULL DEFAULT 0.2,
    max_tokens INTEGER NOT NULL DEFAULT 1500,
    is_default INTEGER NOT NULL DEFAULT 0,
    allow_diff_upload INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_accounts (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    display_name TEXT NOT NULL,
    email_address TEXT NOT NULL,
    smtp_host TEXT,
    smtp_port INTEGER,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_recipients (
    id TEXT PRIMARY KEY,
    name TEXT,
    email_address TEXT NOT NULL UNIQUE,
    default_type TEXT NOT NULL DEFAULT 'to',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_delivery_logs (
    id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL,
    account_id TEXT,
    recipients_json TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL,
    error_message TEXT,
    sent_at TEXT NOT NULL,
    FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE,
    FOREIGN KEY (account_id) REFERENCES email_accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS integrations (
    id TEXT PRIMARY KEY,
    provider_key TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    is_enabled INTEGER NOT NULL DEFAULT 0,
    config_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS integration_accounts (
    id TEXT PRIMARY KEY,
    integration_id TEXT NOT NULL,
    account_label TEXT NOT NULL,
    external_user_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS external_activities (
    id TEXT PRIMARY KEY,
    integration_id TEXT NOT NULL,
    external_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    occurred_at TEXT NOT NULL,
    raw_payload_json TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(integration_id, external_id),
    FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS web_automation_profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    target_url TEXT NOT NULL,
    browser_profile_key TEXT NOT NULL,
    submit_mode TEXT NOT NULL DEFAULT 'auto_fill_only',
    submit_selector TEXT,
    login_check_selector TEXT,
    is_enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS web_automation_field_mappings (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    source_field TEXT NOT NULL,
    target_selector TEXT NOT NULL,
    action_type TEXT NOT NULL DEFAULT 'fill',
    static_value TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (profile_id) REFERENCES web_automation_profiles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS web_automation_runs (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    report_id TEXT,
    status TEXT NOT NULL,
    error_message TEXT,
    started_at TEXT NOT NULL,
    completed_at TEXT,
    FOREIGN KEY (profile_id) REFERENCES web_automation_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS application_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO application_settings (key, value, updated_at) VALUES
    ('timezone', 'Asia/Makassar', datetime('now')),
    ('theme', 'system', datetime('now')),
    ('git_date_mode', 'author', datetime('now')),
    ('default_report_language', 'id', datetime('now'));
