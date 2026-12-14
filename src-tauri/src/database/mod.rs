use std::path::Path;
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::error::AppError;
use crate::git::analyzer::ParsedCommit;
use crate::ai::has_stored_api_key;
use crate::automation::load_web_credentials;
use crate::email::has_stored_email_password;
use crate::models::{
    AiProviderConfig, AppSettings, CommitFileRecord, CommitQueryFilter, CommitRecord,
    DashboardSummary, EmailAccount, EmailDeliveryLog, ReportActivity, ReportRecord,
    ReportSection, ReportTemplate, Repository, RepositoryScanWithRepo, SaveAiProviderRequest,
    SaveEmailAccountRequest, SaveWebProfileRequest, WebAutomationFieldMapping,
    WebAutomationProfile, WebAutomationRun,
};

const INITIAL_MIGRATION: &str = include_str!("../../migrations/001_initial_schema.sql");

pub struct NewRepositoryRecord {
    pub name: String,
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
}

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, AppError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let conn = Connection::open(path)?;
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")?;

        let db = Self {
            conn: Mutex::new(conn),
        };
        db.run_migrations()?;
        Ok(db)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, AppError> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch("PRAGMA foreign_keys = ON;")?;

        let db = Self {
            conn: Mutex::new(conn),
        };
        db.run_migrations()?;
        Ok(db)
    }

    fn run_migrations(&self) -> Result<(), AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.execute_batch(INITIAL_MIGRATION)?;

        let applied: Option<i64> = conn
            .query_row(
                "SELECT version FROM schema_migrations WHERE version = 1",
                [],
                |row| row.get(0),
            )
            .optional()?;

        if applied.is_none() {
            conn.execute(
                "INSERT INTO schema_migrations (version, name, applied_at) VALUES (1, 'initial_schema', ?1)",
                params![Utc::now().to_rfc3339()],
            )?;
        }

        let has_alias_col: bool = {
            let mut stmt = conn.prepare("PRAGMA table_info(repositories)")?;
            let names = stmt.query_map([], |row| row.get::<_, String>(1))?;
            let found = names.flatten().any(|col| col == "alias");
            found
        };
        if !has_alias_col {
            conn.execute("ALTER TABLE repositories ADD COLUMN alias TEXT", [])?;
        }

        let now = Utc::now().to_rfc3339();
        let system_templates = [
            (
                "tpl-daily",
                "Daily Developer Report",
                "Standard daily report with summary, project activities, results, blockers, and next-day plan.",
                "daily",
                r#"["summary","activities","results","blockers","next_plan"]"#,
            ),
            (
                "tpl-technical",
                "Technical Work Report",
                "Engineering breakdown with implementation, issues, and technical results.",
                "technical",
                r#"["summary","implementation","issues","results"]"#,
            ),
            (
                "tpl-management",
                "Management Report",
                "Executive summary, completed tasks, risks, and next steps.",
                "management",
                r#"["executive_summary","completed_tasks","risks","next_steps"]"#,
            ),
            (
                "tpl-standup-markdown",
                "Daily Report",
                "Daily report template with yesterday, today plan, completed tasks, and blockers.",
                "standup_markdown",
                r#"["yesterday","today_plan","completed","blockers"]"#,
            ),
        ];

        for (id, name, desc, ttype, schema) in system_templates {
            conn.execute(
                "INSERT OR IGNORE INTO report_templates
                 (id, name, description, template_type, schema_json, is_system, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6)",
                params![id, name, desc, ttype, schema, now],
            )?;
        }

        conn.execute(
            "UPDATE report_templates
             SET name = 'Daily Report',
                 description = 'Daily report template with yesterday, today plan, completed tasks, and blockers.'
             WHERE id = 'tpl-standup-markdown'
               AND name = 'Daily Standup (Markdown)'",
            [],
        )?;

        conn.execute(
            "INSERT OR IGNORE INTO web_automation_profiles (
                id, name, target_url, browser_profile_key, submit_mode,
                submit_selector, login_check_selector, is_enabled, created_at, updated_at
             ) VALUES (
                'wp-mitra-kanban',
                'Mitra Adhikari Kanban (Agung Priority)',
                'https://mitraadhikaritech.co.id/projects/project/agung-priority/kanban',
                'mitra-adhikari-kanban',
                'auto_fill_only',
                NULL,
                NULL,
                1,
                ?1,
                ?1
             )",
            params![now],
        )?;

        conn.execute(
            "INSERT OR IGNORE INTO web_automation_field_mappings (
                id, profile_id, source_field, target_selector, action_type, static_value, sort_order
             ) VALUES (
                'wpm-mitra-kanban-1',
                'wp-mitra-kanban',
                'report.full_markdown',
                'section.duty-content tg-item-wysiwyg .ck-editor__editable[contenteditable=\"true\"], .ck-editor__editable[contenteditable=\"true\"], textarea',
                'rich_text',
                NULL,
                0
             )",
            [],
        )?;

        conn.execute(
            "UPDATE web_automation_field_mappings
             SET target_selector = 'section.duty-content tg-item-wysiwyg .ck-editor__editable[contenteditable=\"true\"], .ck-editor__editable[contenteditable=\"true\"], textarea'
             WHERE id = 'wpm-mitra-kanban-1'
               AND target_selector = '.ck-editor__editable[contenteditable=\"true\"], textarea, [contenteditable=\"true\"]'",
            [],
        )?;

        Ok(())
    }

    pub fn insert_repository(&self, record: NewRepositoryRecord) -> Result<Repository, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");

        let existing: Option<String> = conn
            .query_row(
                "SELECT id FROM repositories WHERE path = ?1",
                params![record.path],
                |row| row.get(0),
            )
            .optional()?;

        if existing.is_some() {
            return Err(AppError::DuplicateRepository(record.path));
        }

        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();

        conn.execute(
            "INSERT INTO repositories (
                id, name, path, current_branch, is_detached_head, is_worktree,
                remote_count, last_commit_hash, last_commit_message, last_commit_date,
                health_status, status_message, is_enabled, last_scanned_at, created_at, updated_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 1, ?13, ?13, ?13)",
            params![
                id,
                record.name,
                record.path,
                record.current_branch,
                i32::from(record.is_detached_head),
                i32::from(record.is_worktree),
                record.remote_count,
                record.last_commit_hash,
                record.last_commit_message,
                record.last_commit_date,
                record.health_status,
                record.status_message,
                now,
            ],
        )?;

        Self::record_scan_conn(&conn, &id, "success", None)?;
        Self::get_repository_conn(&conn, &id)
    }

    pub fn list_repositories(&self) -> Result<Vec<Repository>, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, name, alias, path, current_branch, is_detached_head, is_worktree,
                    remote_count, last_commit_hash, last_commit_message, last_commit_date,
                    health_status, status_message, is_enabled, last_scanned_at, created_at, updated_at
             FROM repositories
             ORDER BY COALESCE(NULLIF(TRIM(alias), ''), name) COLLATE NOCASE ASC",
        )?;

        let rows = stmt.query_map([], Self::map_repository_row)?;
        let mut repos = Vec::new();
        for row in rows {
            repos.push(row?);
        }
        Ok(repos)
    }

    pub fn update_repository_alias(
        &self,
        id: &str,
        alias: Option<&str>,
    ) -> Result<Repository, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let now = Utc::now().to_rfc3339();
        let normalized_alias = alias.map(str::trim).filter(|s| !s.is_empty());

        let affected = conn.execute(
            "UPDATE repositories SET alias = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, normalized_alias, now],
        )?;

        if affected == 0 {
            return Err(AppError::NotFound(id.to_string()));
        }

        Self::get_repository_conn(&conn, id)
    }

    pub fn get_repository(&self, id: &str) -> Result<Repository, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        Self::get_repository_conn(&conn, id)
    }

    pub fn update_repository_snapshot(
        &self,
        id: &str,
        record: NewRepositoryRecord,
    ) -> Result<Repository, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let now = Utc::now().to_rfc3339();

        let affected = conn.execute(
            "UPDATE repositories SET
                name = ?2,
                current_branch = ?3,
                is_detached_head = ?4,
                is_worktree = ?5,
                remote_count = ?6,
                last_commit_hash = ?7,
                last_commit_message = ?8,
                last_commit_date = ?9,
                health_status = ?10,
                status_message = ?11,
                last_scanned_at = ?12,
                updated_at = ?12
             WHERE id = ?1",
            params![
                id,
                record.name,
                record.current_branch,
                i32::from(record.is_detached_head),
                i32::from(record.is_worktree),
                record.remote_count,
                record.last_commit_hash,
                record.last_commit_message,
                record.last_commit_date,
                record.health_status,
                record.status_message,
                now,
            ],
        )?;

        if affected == 0 {
            return Err(AppError::NotFound(id.to_string()));
        }

        let scan_status = if record.health_status == "healthy" {
            "success"
        } else {
            "error"
        };
        Self::record_scan_conn(&conn, id, scan_status, record.status_message.as_deref())?;
        Self::get_repository_conn(&conn, id)
    }

    pub fn mark_repository_unavailable(
        &self,
        id: &str,
        message: &str,
    ) -> Result<Repository, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let now = Utc::now().to_rfc3339();

        let affected = conn.execute(
            "UPDATE repositories SET
                health_status = 'unavailable',
                status_message = ?2,
                last_scanned_at = ?3,
                updated_at = ?3
             WHERE id = ?1",
            params![id, message, now],
        )?;

        if affected == 0 {
            return Err(AppError::NotFound(id.to_string()));
        }

        Self::record_scan_conn(&conn, id, "error", Some(message))?;
        Self::get_repository_conn(&conn, id)
    }

    pub fn set_repository_enabled(&self, id: &str, enabled: bool) -> Result<Repository, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let now = Utc::now().to_rfc3339();

        let affected = conn.execute(
            "UPDATE repositories SET is_enabled = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, i32::from(enabled), now],
        )?;

        if affected == 0 {
            return Err(AppError::NotFound(id.to_string()));
        }

        Self::get_repository_conn(&conn, id)
    }

    pub fn delete_repository(&self, id: &str) -> Result<(), AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let affected = conn.execute("DELETE FROM repositories WHERE id = ?1", params![id])?;

        if affected == 0 {
            return Err(AppError::NotFound(id.to_string()));
        }
        Ok(())
    }

    pub fn has_repository_path(&self, path: &str) -> Result<bool, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let found: Option<String> = conn
            .query_row(
                "SELECT id FROM repositories WHERE path = ?1",
                params![path],
                |row| row.get(0),
            )
            .optional()?;
        Ok(found.is_some())
    }

    pub fn get_dashboard_summary(&self) -> Result<DashboardSummary, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");

        let total_repositories: usize =
            conn.query_row("SELECT COUNT(*) FROM repositories", [], |r| r.get(0))?;
        let enabled_repositories: usize = conn.query_row(
            "SELECT COUNT(*) FROM repositories WHERE is_enabled = 1",
            [],
            |r| r.get(0),
        )?;
        let healthy_repositories: usize = conn.query_row(
            "SELECT COUNT(*) FROM repositories WHERE health_status = 'healthy'",
            [],
            |r| r.get(0),
        )?;
        let unavailable_repositories: usize = conn.query_row(
            "SELECT COUNT(*) FROM repositories WHERE health_status != 'healthy'",
            [],
            |r| r.get(0),
        )?;

        let total_commits_stored: usize =
            conn.query_row("SELECT COUNT(*) FROM commits", [], |r| r.get(0))?;

        let mut stmt = conn.prepare(
            "SELECT s.id, s.repository_id, r.name, s.status, s.commits_found, s.error_message, s.started_at
             FROM repository_scans s
             INNER JOIN repositories r ON r.id = s.repository_id
             ORDER BY s.started_at DESC
             LIMIT 10",
        )?;

        let recent_scans = stmt
            .query_map([], |row| {
                Ok(RepositoryScanWithRepo {
                    id: row.get(0)?,
                    repository_id: row.get(1)?,
                    repository_name: row.get(2)?,
                    status: row.get(3)?,
                    commits_found: row.get(4)?,
                    error_message: row.get(5)?,
                    started_at: row.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        drop(stmt);
        drop(conn);

        let recent_commits = self.query_commits(&CommitQueryFilter {
            repository_ids: None,
            author_query: None,
            start_date: None,
            end_date: None,
            date_mode: Some("author".to_string()),
            include_merges: Some(true),
            limit: Some(8),
        })?;

        Ok(DashboardSummary {
            total_repositories,
            enabled_repositories,
            healthy_repositories,
            unavailable_repositories,
            total_commits_stored,
            recent_scans,
            recent_commits,
        })
    }

    pub fn upsert_commits(
        &self,
        repository_id: &str,
        commits: &[ParsedCommit],
    ) -> Result<usize, AppError> {
        let mut conn = self.conn.lock().expect("database mutex poisoned");
        let tx = conn.transaction()?;
        let now = Utc::now().to_rfc3339();
        let mut inserted = 0usize;

        for commit in commits {
            let existing: Option<String> = tx
                .query_row(
                    "SELECT id FROM commits WHERE repository_id = ?1 AND commit_hash = ?2",
                    params![repository_id, commit.commit_hash],
                    |r| r.get(0),
                )
                .optional()?;

            if existing.is_some() {
                continue;
            }

            let commit_id = Uuid::new_v4().to_string();
            let parents_json = serde_json::to_string(&commit.parent_hashes).unwrap_or_default();

            tx.execute(
                "INSERT INTO commits (
                    id, repository_id, commit_hash, short_hash, message,
                    author_name, author_email, author_date, committer_date,
                    branch_name, parent_hashes, is_merge, insertions, deletions, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
                params![
                    commit_id,
                    repository_id,
                    commit.commit_hash,
                    commit.short_hash,
                    commit.message,
                    commit.author_name,
                    commit.author_email,
                    commit.author_date,
                    commit.committer_date,
                    commit.branch_hint,
                    parents_json,
                    i32::from(commit.is_merge),
                    commit.insertions,
                    commit.deletions,
                    now,
                ],
            )?;

            for file in &commit.files {
                tx.execute(
                    "INSERT INTO commit_files (
                        id, commit_id, file_path, change_status, insertions, deletions, is_binary
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![
                        Uuid::new_v4().to_string(),
                        commit_id,
                        file.file_path,
                        file.change_status,
                        file.insertions,
                        file.deletions,
                        i32::from(file.is_binary),
                    ],
                )?;
            }

            inserted += 1;
        }

        tx.execute(
            "INSERT INTO repository_scans (id, repository_id, status, commits_found, error_message, started_at, completed_at)
             VALUES (?1, ?2, 'success', ?3, NULL, ?4, ?4)",
            params![Uuid::new_v4().to_string(), repository_id, inserted as i64, now],
        )?;

        tx.commit()?;
        Ok(inserted)
    }

    pub fn query_commits(&self, filter: &CommitQueryFilter) -> Result<Vec<CommitRecord>, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let date_col = if filter.date_mode.as_deref() == Some("committer") {
            "c.committer_date"
        } else {
            "c.author_date"
        };

        let mut sql = format!(
            "SELECT c.id, c.repository_id, r.name, c.commit_hash, c.short_hash, c.message,
                    c.author_name, c.author_email, c.author_date, c.committer_date,
                    c.branch_name, c.parent_hashes, c.is_merge, c.insertions, c.deletions
             FROM commits c
             INNER JOIN repositories r ON r.id = c.repository_id
             WHERE 1 = 1"
        );

        let mut bound: Vec<rusqlite::types::Value> = Vec::new();

        if let Some(repo_ids) = &filter.repository_ids {
            if !repo_ids.is_empty() {
                let placeholders: Vec<String> = repo_ids
                    .iter()
                    .enumerate()
                    .map(|(idx, id)| {
                        bound.push(rusqlite::types::Value::Text(id.clone()));
                        format!("?{}", bound.len() + idx * 0)
                    })
                    .collect();
                sql.push_str(&format!(" AND c.repository_id IN ({})", placeholders.join(", ")));
            }
        }

        if let Some(author) = filter.author_query.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let pattern = format!("%{author}%");
            bound.push(rusqlite::types::Value::Text(pattern.clone()));
            let p1 = bound.len();
            bound.push(rusqlite::types::Value::Text(pattern));
            let p2 = bound.len();
            sql.push_str(&format!(" AND (c.author_name LIKE ?{p1} OR c.author_email LIKE ?{p2})"));
        }

        if let Some(start) = filter.start_date.as_deref().filter(|s| !s.is_empty()) {
            bound.push(rusqlite::types::Value::Text(start.to_string()));
            let p = bound.len();
            sql.push_str(&format!(" AND {date_col} >= ?{p}"));
        }

        if let Some(end) = filter.end_date.as_deref().filter(|s| !s.is_empty()) {
            bound.push(rusqlite::types::Value::Text(end.to_string()));
            let p = bound.len();
            sql.push_str(&format!(" AND {date_col} <= ?{p}"));
        }

        if filter.include_merges == Some(false) {
            sql.push_str(" AND c.is_merge = 0");
        }

        let limit = filter.limit.unwrap_or(200).min(1000) as i64;
        bound.push(rusqlite::types::Value::Integer(limit));
        let limit_param = bound.len();
        sql.push_str(&format!(" ORDER BY {date_col} DESC LIMIT ?{limit_param}"));

        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(rusqlite::params_from_iter(bound.iter()), |row| {
            let parents_json: Option<String> = row.get(11)?;
            let parent_hashes = parents_json
                .as_deref()
                .and_then(|j| serde_json::from_str::<Vec<String>>(j).ok())
                .unwrap_or_default();

            Ok(CommitRecord {
                id: row.get(0)?,
                repository_id: row.get(1)?,
                repository_name: row.get(2)?,
                commit_hash: row.get(3)?,
                short_hash: row.get(4)?,
                message: row.get(5)?,
                author_name: row.get(6)?,
                author_email: row.get(7)?,
                author_date: row.get(8)?,
                committer_date: row.get(9)?,
                branch_name: row.get(10)?,
                parent_hashes,
                is_merge: row.get::<_, i32>(12)? != 0,
                insertions: row.get(13)?,
                deletions: row.get(14)?,
                files: Vec::new(),
            })
        })?;

        let mut commits: Vec<CommitRecord> = rows.collect::<Result<Vec<_>, _>>()?;

        let mut file_stmt = conn.prepare(
            "SELECT id, commit_id, file_path, change_status, insertions, deletions, is_binary
             FROM commit_files WHERE commit_id = ?1",
        )?;

        for commit in &mut commits {
            let file_rows = file_stmt.query_map(params![commit.id], |r| {
                Ok(CommitFileRecord {
                    id: r.get(0)?,
                    commit_id: r.get(1)?,
                    file_path: r.get(2)?,
                    change_status: r.get(3)?,
                    insertions: r.get(4)?,
                    deletions: r.get(5)?,
                    is_binary: r.get::<_, i32>(6)? != 0,
                })
            })?;
            commit.files = file_rows.collect::<Result<Vec<_>, _>>()?;
        }

        Ok(commits)
    }

    pub fn list_commit_authors(&self) -> Result<Vec<String>, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT DISTINCT author_name || ' <' || author_email || '>' AS identity
             FROM commits
             ORDER BY identity COLLATE NOCASE ASC",
        )?;
        let rows = stmt.query_map([], |r| r.get(0))?;
        Ok(rows.collect::<Result<Vec<String>, _>>()?)
    }

    pub fn list_report_templates(&self) -> Result<Vec<ReportTemplate>, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, name, description, template_type, schema_json, is_system, created_at, updated_at
             FROM report_templates ORDER BY CASE WHEN id = 'tpl-standup-markdown' THEN 0 ELSE 1 END, is_system DESC, name ASC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(ReportTemplate {
                id: r.get(0)?,
                name: r.get(1)?,
                description: r.get(2)?,
                template_type: r.get(3)?,
                schema_json: r.get(4)?,
                is_system: r.get::<_, i32>(5)? != 0,
                created_at: r.get(6)?,
                updated_at: r.get(7)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn create_report(
        &self,
        id: &str,
        title: &str,
        template_id: &str,
        language: &str,
        style: &str,
        generated_content_json: &str,
        sections: &[ReportSection],
        activities: &[ReportActivity],
    ) -> Result<ReportRecord, AppError> {
        let mut conn = self.conn.lock().expect("database mutex poisoned");
        let tx = conn.transaction()?;
        let now = Utc::now().to_rfc3339();

        tx.execute(
            "INSERT INTO reports (
                id, title, period_id, template_id, status,
                generated_content_json, edited_content_json, language, style, created_at, updated_at
             ) VALUES (?1, ?2, NULL, ?3, 'generated', ?4, ?4, ?5, ?6, ?7, ?7)",
            params![id, title, template_id, generated_content_json, language, style, now],
        )?;

        for s in sections {
            tx.execute(
                "INSERT INTO report_sections (
                    id, report_id, repository_id, section_key, title, content, sort_order, is_manually_edited
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    s.id,
                    id,
                    s.repository_id,
                    s.section_key,
                    s.title,
                    s.content,
                    s.sort_order,
                    i32::from(s.is_manually_edited),
                ],
            )?;
        }

        for a in activities {
            tx.execute(
                "INSERT INTO report_activities (
                    id, report_id, section_id, repository_id, source_type, source_ref_id,
                    category, description, is_included, sort_order
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    a.id,
                    id,
                    a.section_id,
                    a.repository_id,
                    a.source_type,
                    a.source_ref_id,
                    a.category,
                    a.description,
                    i32::from(a.is_included),
                    a.sort_order,
                ],
            )?;
        }

        tx.commit()?;
        drop(conn);
        self.get_report(id)
    }

    pub fn list_reports(&self, status_filter: Option<&str>) -> Result<Vec<ReportRecord>, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut sql = "SELECT id, title, period_id, template_id, status,
                              generated_content_json, edited_content_json, language, style, created_at, updated_at
                       FROM reports".to_string();
        if status_filter.is_some() {
            sql.push_str(" WHERE status = ?1");
        }
        sql.push_str(" ORDER BY updated_at DESC");

        let mut stmt = conn.prepare(&sql)?;
        let rows = if let Some(status) = status_filter {
            stmt.query_map(params![status], Self::map_report_row)?
        } else {
            stmt.query_map([], Self::map_report_row)?
        };

        let reports = rows.collect::<Result<Vec<_>, _>>()?;
        Ok(reports)
    }

    pub fn get_report(&self, id: &str) -> Result<ReportRecord, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut report = conn
            .query_row(
                "SELECT id, title, period_id, template_id, status,
                        generated_content_json, edited_content_json, language, style, created_at, updated_at
                 FROM reports WHERE id = ?1",
                params![id],
                Self::map_report_row,
            )
            .optional()?
            .ok_or_else(|| AppError::NotFound(id.to_string()))?;

        let mut sec_stmt = conn.prepare(
            "SELECT id, report_id, repository_id, section_key, title, content, sort_order, is_manually_edited
             FROM report_sections WHERE report_id = ?1 ORDER BY sort_order ASC",
        )?;
        report.sections = sec_stmt
            .query_map(params![id], |r| {
                Ok(ReportSection {
                    id: r.get(0)?,
                    report_id: r.get(1)?,
                    repository_id: r.get(2)?,
                    section_key: r.get(3)?,
                    title: r.get(4)?,
                    content: r.get(5)?,
                    sort_order: r.get(6)?,
                    is_manually_edited: r.get::<_, i32>(7)? != 0,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut act_stmt = conn.prepare(
            "SELECT a.id, a.report_id, a.section_id, a.repository_id, r.name,
                    a.source_type, a.source_ref_id, a.category, a.description, a.is_included, a.sort_order
             FROM report_activities a
             LEFT JOIN repositories r ON r.id = a.repository_id
             WHERE a.report_id = ?1 ORDER BY a.sort_order ASC",
        )?;
        report.activities = act_stmt
            .query_map(params![id], |r| {
                Ok(ReportActivity {
                    id: r.get(0)?,
                    report_id: r.get(1)?,
                    section_id: r.get(2)?,
                    repository_id: r.get(3)?,
                    repository_name: r.get(4)?,
                    source_type: r.get(5)?,
                    source_ref_id: r.get(6)?,
                    category: r.get(7)?,
                    description: r.get(8)?,
                    is_included: r.get::<_, i32>(9)? != 0,
                    sort_order: r.get(10)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        Ok(report)
    }

    pub fn save_report(
        &self,
        id: &str,
        title: &str,
        status: &str,
        edited_content_json: Option<&str>,
        sections: &[ReportSection],
        activities: &[ReportActivity],
    ) -> Result<ReportRecord, AppError> {
        let mut conn = self.conn.lock().expect("database mutex poisoned");
        let tx = conn.transaction()?;
        let now = Utc::now().to_rfc3339();

        // Keep generated_content_json untouched so the original output stays auditable.
        let affected = tx.execute(
            "UPDATE reports SET
                title = ?2,
                status = ?3,
                edited_content_json = ?4,
                updated_at = ?5
             WHERE id = ?1",
            params![id, title, status, edited_content_json, now],
        )?;

        if affected == 0 {
            return Err(AppError::NotFound(id.to_string()));
        }

        tx.execute("DELETE FROM report_sections WHERE report_id = ?1", params![id])?;
        for (idx, s) in sections.iter().enumerate() {
            tx.execute(
                "INSERT INTO report_sections (
                    id, report_id, repository_id, section_key, title, content, sort_order, is_manually_edited
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    s.id,
                    id,
                    s.repository_id,
                    s.section_key,
                    s.title,
                    s.content,
                    idx as i64,
                    i32::from(s.is_manually_edited),
                ],
            )?;
        }

        tx.execute("DELETE FROM report_activities WHERE report_id = ?1", params![id])?;
        for (idx, a) in activities.iter().enumerate() {
            tx.execute(
                "INSERT INTO report_activities (
                    id, report_id, section_id, repository_id, source_type, source_ref_id,
                    category, description, is_included, sort_order
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    a.id,
                    id,
                    a.section_id,
                    a.repository_id,
                    a.source_type,
                    a.source_ref_id,
                    a.category,
                    a.description,
                    i32::from(a.is_included),
                    idx as i64,
                ],
            )?;
        }

        tx.commit()?;
        drop(conn);
        self.get_report(id)
    }

    pub fn duplicate_report(&self, source_id: &str) -> Result<ReportRecord, AppError> {
        let source = self.get_report(source_id)?;
        let new_id = Uuid::new_v4().to_string();
        let new_title = format!("{} (Copy)", source.title);

        let sections: Vec<ReportSection> = source
            .sections
            .into_iter()
            .map(|mut s| {
                s.id = Uuid::new_v4().to_string();
                s.report_id = new_id.clone();
                s
            })
            .collect();

        let activities: Vec<ReportActivity> = source
            .activities
            .into_iter()
            .map(|mut a| {
                a.id = Uuid::new_v4().to_string();
                a.report_id = new_id.clone();
                a
            })
            .collect();

        let created = self.create_report(
            &new_id,
            &new_title,
            source.template_id.as_deref().unwrap_or("tpl-daily"),
            &source.language,
            &source.style,
            source.edited_content_json.as_deref().unwrap_or(""),
            &sections,
            &activities,
        )?;

        self.save_report(
            &created.id,
            &created.title,
            "draft",
            created.edited_content_json.as_deref(),
            &created.sections,
            &created.activities,
        )
    }

    pub fn delete_report(&self, id: &str) -> Result<(), AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let affected = conn.execute("DELETE FROM reports WHERE id = ?1", params![id])?;
        if affected == 0 {
            return Err(AppError::NotFound(id.to_string()));
        }
        Ok(())
    }

    pub fn list_ai_providers(&self) -> Result<Vec<AiProviderConfig>, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, name, provider_type, api_endpoint, model, temperature,
                    max_tokens, is_default, allow_diff_upload, created_at, updated_at
             FROM ai_provider_configs
             ORDER BY is_default DESC, name COLLATE NOCASE ASC",
        )?;

        let rows = stmt.query_map([], |r| {
            let id: String = r.get(0)?;
            Ok(AiProviderConfig {
                has_api_key: has_stored_api_key(&id),
                id,
                name: r.get(1)?,
                provider_type: r.get(2)?,
                api_endpoint: r.get(3)?,
                model: r.get(4)?,
                temperature: r.get(5)?,
                max_tokens: r.get(6)?,
                is_default: r.get::<_, i32>(7)? != 0,
                allow_diff_upload: r.get::<_, i32>(8)? != 0,
                created_at: r.get(9)?,
                updated_at: r.get(10)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn get_ai_provider(&self, id: &str) -> Result<AiProviderConfig, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.query_row(
            "SELECT id, name, provider_type, api_endpoint, model, temperature,
                    max_tokens, is_default, allow_diff_upload, created_at, updated_at
             FROM ai_provider_configs WHERE id = ?1",
            params![id],
            |r| {
                let id: String = r.get(0)?;
                Ok(AiProviderConfig {
                    has_api_key: has_stored_api_key(&id),
                    id,
                    name: r.get(1)?,
                    provider_type: r.get(2)?,
                    api_endpoint: r.get(3)?,
                    model: r.get(4)?,
                    temperature: r.get(5)?,
                    max_tokens: r.get(6)?,
                    is_default: r.get::<_, i32>(7)? != 0,
                    allow_diff_upload: r.get::<_, i32>(8)? != 0,
                    created_at: r.get(9)?,
                    updated_at: r.get(10)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(id.to_string()))
    }

    pub fn upsert_ai_provider(&self, req: &SaveAiProviderRequest) -> Result<AiProviderConfig, AppError> {
        let mut conn = self.conn.lock().expect("database mutex poisoned");
        let tx = conn.transaction()?;
        let now = Utc::now().to_rfc3339();
        let id = req
            .id
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| Uuid::new_v4().to_string());

        if req.is_default {
            tx.execute("UPDATE ai_provider_configs SET is_default = 0", [])?;
        }

        tx.execute(
            "INSERT INTO ai_provider_configs (
                id, name, provider_type, api_endpoint, model, temperature,
                max_tokens, is_default, allow_diff_upload, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                provider_type = excluded.provider_type,
                api_endpoint = excluded.api_endpoint,
                model = excluded.model,
                temperature = excluded.temperature,
                max_tokens = excluded.max_tokens,
                is_default = excluded.is_default,
                allow_diff_upload = excluded.allow_diff_upload,
                updated_at = excluded.updated_at",
            params![
                id,
                req.name.trim(),
                req.provider_type.trim(),
                req.api_endpoint.trim(),
                req.model.trim(),
                req.temperature,
                req.max_tokens,
                i32::from(req.is_default),
                i32::from(req.allow_diff_upload),
                now,
            ],
        )?;

        tx.commit()?;
        drop(conn);
        self.get_ai_provider(&id)
    }

    pub fn delete_ai_provider(&self, id: &str) -> Result<(), AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let affected = conn.execute("DELETE FROM ai_provider_configs WHERE id = ?1", params![id])?;
        if affected == 0 {
            return Err(AppError::NotFound(id.to_string()));
        }
        Ok(())
    }

    pub fn list_email_accounts(&self) -> Result<Vec<EmailAccount>, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, provider, display_name, email_address, smtp_host, smtp_port,
                    is_default, created_at, updated_at
             FROM email_accounts
             ORDER BY is_default DESC, email_address COLLATE NOCASE ASC",
        )?;

        let rows = stmt.query_map([], |r| {
            let id: String = r.get(0)?;
            Ok(EmailAccount {
                has_password: has_stored_email_password(&id),
                id,
                provider: r.get(1)?,
                display_name: r.get(2)?,
                email_address: r.get(3)?,
                smtp_host: r.get(4)?,
                smtp_port: r.get(5)?,
                is_default: r.get::<_, i32>(6)? != 0,
                created_at: r.get(7)?,
                updated_at: r.get(8)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn get_email_account(&self, id: &str) -> Result<EmailAccount, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.query_row(
            "SELECT id, provider, display_name, email_address, smtp_host, smtp_port,
                    is_default, created_at, updated_at
             FROM email_accounts WHERE id = ?1",
            params![id],
            |r| {
                let id: String = r.get(0)?;
                Ok(EmailAccount {
                    has_password: has_stored_email_password(&id),
                    id,
                    provider: r.get(1)?,
                    display_name: r.get(2)?,
                    email_address: r.get(3)?,
                    smtp_host: r.get(4)?,
                    smtp_port: r.get(5)?,
                    is_default: r.get::<_, i32>(6)? != 0,
                    created_at: r.get(7)?,
                    updated_at: r.get(8)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(id.to_string()))
    }

    pub fn upsert_email_account(&self, req: &SaveEmailAccountRequest) -> Result<EmailAccount, AppError> {
        let mut conn = self.conn.lock().expect("database mutex poisoned");
        let tx = conn.transaction()?;
        let now = Utc::now().to_rfc3339();
        let id = req
            .id
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| Uuid::new_v4().to_string());

        if req.is_default {
            tx.execute("UPDATE email_accounts SET is_default = 0", [])?;
        }

        tx.execute(
            "INSERT INTO email_accounts (
                id, provider, display_name, email_address, smtp_host, smtp_port,
                is_default, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
             ON CONFLICT(id) DO UPDATE SET
                provider = excluded.provider,
                display_name = excluded.display_name,
                email_address = excluded.email_address,
                smtp_host = excluded.smtp_host,
                smtp_port = excluded.smtp_port,
                is_default = excluded.is_default,
                updated_at = excluded.updated_at",
            params![
                id,
                req.provider.trim(),
                req.display_name.trim(),
                req.email_address.trim(),
                req.smtp_host.trim(),
                req.smtp_port,
                i32::from(req.is_default),
                now,
            ],
        )?;

        tx.commit()?;
        drop(conn);
        self.get_email_account(&id)
    }

    pub fn delete_email_account(&self, id: &str) -> Result<(), AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let affected = conn.execute("DELETE FROM email_accounts WHERE id = ?1", params![id])?;
        if affected == 0 {
            return Err(AppError::NotFound(id.to_string()));
        }
        Ok(())
    }

    pub fn record_email_delivery_log(
        &self,
        report_id: &str,
        account_id: Option<&str>,
        recipients_json: &str,
        subject: &str,
        status: &str,
        error_message: Option<&str>,
    ) -> Result<EmailDeliveryLog, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO email_delivery_logs (
                id, report_id, account_id, recipients_json, subject, status, error_message, sent_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                id,
                report_id,
                account_id,
                recipients_json,
                subject,
                status,
                error_message,
                now
            ],
        )?;

        if status == "sent" {
            conn.execute(
                "UPDATE reports SET status = 'sent', updated_at = ?2 WHERE id = ?1",
                params![report_id, now],
            )?;
        }

        Ok(EmailDeliveryLog {
            id,
            report_id: report_id.to_string(),
            account_id: account_id.map(ToString::to_string),
            recipients_json: recipients_json.to_string(),
            subject: subject.to_string(),
            status: status.to_string(),
            error_message: error_message.map(ToString::to_string),
            sent_at: now,
        })
    }

    pub fn list_email_delivery_logs(&self, report_id: Option<&str>) -> Result<Vec<EmailDeliveryLog>, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut sql = "SELECT id, report_id, account_id, recipients_json, subject, status, error_message, sent_at
                       FROM email_delivery_logs".to_string();
        if report_id.is_some() {
            sql.push_str(" WHERE report_id = ?1");
        }
        sql.push_str(" ORDER BY sent_at DESC LIMIT 50");

        let mut stmt = conn.prepare(&sql)?;
        let rows = if let Some(rid) = report_id {
            stmt.query_map(params![rid], Self::map_delivery_log_row)?
        } else {
            stmt.query_map([], Self::map_delivery_log_row)?
        };
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    fn map_delivery_log_row(r: &Row<'_>) -> rusqlite::Result<EmailDeliveryLog> {
        Ok(EmailDeliveryLog {
            id: r.get(0)?,
            report_id: r.get(1)?,
            account_id: r.get(2)?,
            recipients_json: r.get(3)?,
            subject: r.get(4)?,
            status: r.get(5)?,
            error_message: r.get(6)?,
            sent_at: r.get(7)?,
        })
    }

    pub fn list_web_profiles(&self) -> Result<Vec<WebAutomationProfile>, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, name, target_url, browser_profile_key, submit_mode,
                    submit_selector, login_check_selector, is_enabled, created_at, updated_at
             FROM web_automation_profiles
             ORDER BY name COLLATE NOCASE ASC",
        )?;

        let mut profiles: Vec<WebAutomationProfile> = stmt
            .query_map([], Self::map_web_profile_row)?
            .collect::<Result<Vec<_>, _>>()?;

        let mut map_stmt = conn.prepare(
            "SELECT id, profile_id, source_field, target_selector, action_type, static_value, sort_order
             FROM web_automation_field_mappings
             WHERE profile_id = ?1
             ORDER BY sort_order ASC",
        )?;

        for profile in &mut profiles {
            profile.mappings = map_stmt
                .query_map(params![profile.id], Self::map_web_mapping_row)?
                .collect::<Result<Vec<_>, _>>()?;
        }

        Ok(profiles)
    }

    pub fn get_web_profile(&self, id: &str) -> Result<WebAutomationProfile, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut profile = conn
            .query_row(
                "SELECT id, name, target_url, browser_profile_key, submit_mode,
                        submit_selector, login_check_selector, is_enabled, created_at, updated_at
                 FROM web_automation_profiles WHERE id = ?1",
                params![id],
                Self::map_web_profile_row,
            )
            .optional()?
            .ok_or_else(|| AppError::NotFound(id.to_string()))?;

        let mut map_stmt = conn.prepare(
            "SELECT id, profile_id, source_field, target_selector, action_type, static_value, sort_order
             FROM web_automation_field_mappings
             WHERE profile_id = ?1
             ORDER BY sort_order ASC",
        )?;
        profile.mappings = map_stmt
            .query_map(params![id], Self::map_web_mapping_row)?
            .collect::<Result<Vec<_>, _>>()?;

        Ok(profile)
    }

    pub fn upsert_web_profile(
        &self,
        req: &SaveWebProfileRequest,
    ) -> Result<WebAutomationProfile, AppError> {
        let mut conn = self.conn.lock().expect("database mutex poisoned");
        let tx = conn.transaction()?;
        let now = Utc::now().to_rfc3339();
        let id = req
            .id
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| Uuid::new_v4().to_string());

        tx.execute(
            "INSERT INTO web_automation_profiles (
                id, name, target_url, browser_profile_key, submit_mode,
                submit_selector, login_check_selector, is_enabled, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                target_url = excluded.target_url,
                browser_profile_key = excluded.browser_profile_key,
                submit_mode = excluded.submit_mode,
                submit_selector = excluded.submit_selector,
                login_check_selector = excluded.login_check_selector,
                is_enabled = excluded.is_enabled,
                updated_at = excluded.updated_at",
            params![
                id,
                req.name.trim(),
                req.target_url.trim(),
                req.browser_profile_key.trim(),
                req.submit_mode.trim(),
                req.submit_selector,
                req.login_check_selector,
                i32::from(req.is_enabled),
                now,
            ],
        )?;

        tx.execute(
            "DELETE FROM web_automation_field_mappings WHERE profile_id = ?1",
            params![id],
        )?;

        for (idx, m) in req.mappings.iter().enumerate() {
            let map_id = if m.id.trim().is_empty() {
                Uuid::new_v4().to_string()
            } else {
                m.id.clone()
            };
            tx.execute(
                "INSERT INTO web_automation_field_mappings (
                    id, profile_id, source_field, target_selector, action_type, static_value, sort_order
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    map_id,
                    id,
                    m.source_field.trim(),
                    m.target_selector.trim(),
                    m.action_type.trim(),
                    m.static_value,
                    idx as i64,
                ],
            )?;
        }

        tx.commit()?;
        drop(conn);
        self.get_web_profile(&id)
    }

    pub fn delete_web_profile(&self, id: &str) -> Result<(), AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let affected =
            conn.execute("DELETE FROM web_automation_profiles WHERE id = ?1", params![id])?;
        if affected == 0 {
            return Err(AppError::NotFound(id.to_string()));
        }
        Ok(())
    }

    pub fn record_web_automation_run(
        &self,
        profile_id: &str,
        report_id: Option<&str>,
        status: &str,
        error_message: Option<&str>,
    ) -> Result<WebAutomationRun, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO web_automation_runs (
                id, profile_id, report_id, status, error_message, started_at, completed_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
            params![id, profile_id, report_id, status, error_message, now],
        )?;

        Ok(WebAutomationRun {
            id,
            profile_id: profile_id.to_string(),
            report_id: report_id.map(ToString::to_string),
            status: status.to_string(),
            error_message: error_message.map(ToString::to_string),
            started_at: now.clone(),
            completed_at: Some(now),
        })
    }

    pub fn list_web_automation_runs(&self) -> Result<Vec<WebAutomationRun>, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, profile_id, report_id, status, error_message, started_at, completed_at
             FROM web_automation_runs
             ORDER BY started_at DESC
             LIMIT 30",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(WebAutomationRun {
                id: r.get(0)?,
                profile_id: r.get(1)?,
                report_id: r.get(2)?,
                status: r.get(3)?,
                error_message: r.get(4)?,
                started_at: r.get(5)?,
                completed_at: r.get(6)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    fn map_web_profile_row(r: &Row<'_>) -> rusqlite::Result<WebAutomationProfile> {
        let id: String = r.get(0)?;
        let creds = load_web_credentials(&id).ok().flatten();
        Ok(WebAutomationProfile {
            has_login_credentials: creds.is_some(),
            login_username: creds.map(|c| c.username),
            id,
            name: r.get(1)?,
            target_url: r.get(2)?,
            browser_profile_key: r.get(3)?,
            submit_mode: r.get(4)?,
            submit_selector: r.get(5)?,
            login_check_selector: r.get(6)?,
            is_enabled: r.get::<_, i32>(7)? != 0,
            mappings: Vec::new(),
            created_at: r.get(8)?,
            updated_at: r.get(9)?,
        })
    }

    fn map_web_mapping_row(r: &Row<'_>) -> rusqlite::Result<WebAutomationFieldMapping> {
        Ok(WebAutomationFieldMapping {
            id: r.get(0)?,
            profile_id: r.get(1)?,
            source_field: r.get(2)?,
            target_selector: r.get(3)?,
            action_type: r.get(4)?,
            static_value: r.get(5)?,
            sort_order: r.get(6)?,
        })
    }

    fn map_report_row(r: &Row<'_>) -> rusqlite::Result<ReportRecord> {
        Ok(ReportRecord {
            id: r.get(0)?,
            title: r.get(1)?,
            period_id: r.get(2)?,
            template_id: r.get(3)?,
            status: r.get(4)?,
            generated_content_json: r.get(5)?,
            edited_content_json: r.get(6)?,
            language: r.get(7)?,
            style: r.get(8)?,
            created_at: r.get(9)?,
            updated_at: r.get(10)?,
            sections: Vec::new(),
            activities: Vec::new(),
        })
    }

    pub fn get_settings(&self) -> Result<AppSettings, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let get_val = |key: &str, fallback: &str| -> Result<String, AppError> {
            let val: Option<String> = conn
                .query_row(
                    "SELECT value FROM application_settings WHERE key = ?1",
                    params![key],
                    |r| r.get(0),
                )
                .optional()?;
            Ok(val.unwrap_or_else(|| fallback.to_string()))
        };

        Ok(AppSettings {
            timezone: get_val("timezone", "Asia/Makassar")?,
            theme: get_val("theme", "system")?,
            git_date_mode: get_val("git_date_mode", "author")?,
            default_report_language: get_val("default_report_language", "id")?,
            default_editor: get_val("default_editor", "vscode")?,
            custom_editor_command: get_val("custom_editor_command", "")?,
            default_terminal: get_val("default_terminal", "system")?,
            accent_theme: get_val("accent_theme", "terracotta")?,
        })
    }

    pub fn update_settings(&self, settings: &AppSettings) -> Result<AppSettings, AppError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let now = Utc::now().to_rfc3339();
        let pairs = [
            ("timezone", settings.timezone.as_str()),
            ("theme", settings.theme.as_str()),
            ("git_date_mode", settings.git_date_mode.as_str()),
            (
                "default_report_language",
                settings.default_report_language.as_str(),
            ),
            ("default_editor", settings.default_editor.as_str()),
            (
                "custom_editor_command",
                settings.custom_editor_command.as_str(),
            ),
            ("default_terminal", settings.default_terminal.as_str()),
            ("accent_theme", settings.accent_theme.as_str()),
        ];

        for (key, value) in pairs {
            conn.execute(
                "INSERT INTO application_settings (key, value, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                params![key, value, now],
            )?;
        }

        drop(conn);
        self.get_settings()
    }

    fn record_scan_conn(
        conn: &Connection,
        repository_id: &str,
        status: &str,
        error_message: Option<&str>,
    ) -> Result<(), AppError> {
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO repository_scans (id, repository_id, status, commits_found, error_message, started_at, completed_at)
             VALUES (?1, ?2, ?3, 0, ?4, ?5, ?5)",
            params![Uuid::new_v4().to_string(), repository_id, status, error_message, now],
        )?;
        Ok(())
    }

    fn get_repository_conn(conn: &Connection, id: &str) -> Result<Repository, AppError> {
        conn.query_row(
            "SELECT id, name, alias, path, current_branch, is_detached_head, is_worktree,
                    remote_count, last_commit_hash, last_commit_message, last_commit_date,
                    health_status, status_message, is_enabled, last_scanned_at, created_at, updated_at
             FROM repositories
             WHERE id = ?1",
            params![id],
            Self::map_repository_row,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(id.to_string()))
    }

    fn map_repository_row(row: &Row<'_>) -> rusqlite::Result<Repository> {
        Ok(Repository {
            id: row.get(0)?,
            name: row.get(1)?,
            alias: row.get(2)?,
            path: row.get(3)?,
            current_branch: row.get(4)?,
            is_detached_head: row.get::<_, i32>(5)? != 0,
            is_worktree: row.get::<_, i32>(6)? != 0,
            remote_count: row.get(7)?,
            last_commit_hash: row.get(8)?,
            last_commit_message: row.get(9)?,
            last_commit_date: row.get(10)?,
            health_status: row.get(11)?,
            status_message: row.get(12)?,
            is_enabled: row.get::<_, i32>(13)? != 0,
            last_scanned_at: row.get(14)?,
            created_at: row.get(15)?,
            updated_at: row.get(16)?,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_and_crud_work() {
        let db = Database::open_in_memory().expect("in-memory db should open");

        let settings = db.get_settings().expect("default settings should load");
        assert_eq!(settings.timezone, "Asia/Makassar");

        let repo = db
            .insert_repository(NewRepositoryRecord {
                name: "devreport".to_string(),
                path: "/tmp/devreport".to_string(),
                current_branch: Some("main".to_string()),
                is_detached_head: false,
                is_worktree: false,
                remote_count: 1,
                last_commit_hash: Some("abc1234".to_string()),
                last_commit_message: Some("feat: init".to_string()),
                last_commit_date: Some("2026-12-13T10:00:00+08:00".to_string()),
                health_status: "healthy".to_string(),
                status_message: None,
            })
            .expect("repository insert should succeed");

        assert!(repo.is_enabled);
        assert_eq!(repo.name, "devreport");

        let dup = db.insert_repository(NewRepositoryRecord {
            name: "devreport".to_string(),
            path: "/tmp/devreport".to_string(),
            current_branch: None,
            is_detached_head: false,
            is_worktree: false,
            remote_count: 0,
            last_commit_hash: None,
            last_commit_message: None,
            last_commit_date: None,
            health_status: "healthy".to_string(),
            status_message: None,
        });
        assert!(matches!(dup, Err(AppError::DuplicateRepository(_))));

        let toggled = db
            .set_repository_enabled(&repo.id, false)
            .expect("toggle should succeed");
        assert!(!toggled.is_enabled);

        let summary = db
            .get_dashboard_summary()
            .expect("dashboard summary should load");
        assert_eq!(summary.total_repositories, 1);
        assert_eq!(summary.enabled_repositories, 0);
        assert_eq!(summary.recent_scans.len(), 1);

        db.delete_repository(&repo.id)
            .expect("delete should succeed");
        assert_eq!(db.list_repositories().unwrap().len(), 0);
    }
}
