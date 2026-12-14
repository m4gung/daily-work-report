use std::path::Path;
use std::process::Command;

use crate::error::AppError;
use crate::models::UncommittedFile;

#[derive(Debug, Clone)]
pub struct ParsedCommitFile {
    pub file_path: String,
    pub change_status: String,
    pub insertions: i64,
    pub deletions: i64,
    pub is_binary: bool,
}

#[derive(Debug, Clone)]
pub struct ParsedCommit {
    pub commit_hash: String,
    pub short_hash: String,
    pub author_name: String,
    pub author_email: String,
    pub author_date: String,
    pub committer_date: String,
    pub parent_hashes: Vec<String>,
    pub is_merge: bool,
    pub message: String,
    pub branch_hint: Option<String>,
    pub insertions: i64,
    pub deletions: i64,
    pub files: Vec<ParsedCommitFile>,
}

fn run_git_bytes(repo_path: &Path, args: &[&str]) -> Result<Vec<u8>, AppError> {
    let output = Command::new("git")
        .current_dir(repo_path)
        .env("GIT_TERMINAL_PROMPT", "0")
        .args(args)
        .output()
        .map_err(|e| AppError::GitError(format!("Failed to run git: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        // Empty repository with no commits returns exit 128 on git log.
        if stderr.contains("does not have any commits yet") {
            return Ok(Vec::new());
        }
        return Err(AppError::GitError(stderr));
    }

    Ok(output.stdout)
}

pub fn scan_commit_history(
    repo_path: &Path,
    since_iso: Option<&str>,
    until_iso: Option<&str>,
    max_count: usize,
) -> Result<Vec<ParsedCommit>, AppError> {
    let limit_arg = format!("--max-count={max_count}");
    let mut args: Vec<String> = vec![
        "log".to_string(),
        "--all".to_string(),
        "--date=iso-strict".to_string(),
        // Record separator 0x1e, field separator 0x1f; -z NUL-terminates numstat entries.
        "--format=%x1e%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%cI%x1f%P%x1f%s%x1f%b%x1f%D%x1f".to_string(),
        "--numstat".to_string(),
        "-z".to_string(),
        limit_arg,
    ];

    if let Some(since) = since_iso {
        args.push(format!("--since={since}"));
    }
    if let Some(until) = until_iso {
        args.push(format!("--until={until}"));
    }

    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let raw = run_git_bytes(repo_path, &arg_refs)?;
    if raw.is_empty() {
        return Ok(Vec::new());
    }

    Ok(parse_git_log_output(&raw))
}

fn parse_git_log_output(raw: &[u8]) -> Vec<ParsedCommit> {
    let mut commits = Vec::new();
    for record in raw.split(|&b| b == 0x1e) {
        if record.is_empty() {
            continue;
        }
        let text = String::from_utf8_lossy(record);
        let mut fields = text.splitn(11, '\x1f');

        let Some(commit_hash) = fields.next().map(str::trim).filter(|s| !s.is_empty()) else {
            continue;
        };
        let short_hash = fields.next().unwrap_or("").trim().to_string();
        let author_name = fields.next().unwrap_or("").trim().to_string();
        let author_email = fields.next().unwrap_or("").trim().to_string();
        let author_date = fields.next().unwrap_or("").trim().to_string();
        let committer_date = fields.next().unwrap_or("").trim().to_string();
        let parents_raw = fields.next().unwrap_or("").trim();
        let subject = fields.next().unwrap_or("").trim();
        let body = fields.next().unwrap_or("").trim();
        let refs_raw = fields.next().unwrap_or("").trim();
        let numstat_raw = fields.next().unwrap_or("");

        let parent_hashes: Vec<String> = parents_raw
            .split_whitespace()
            .map(ToString::to_string)
            .collect();
        let is_merge = parent_hashes.len() > 1;

        let message = if body.is_empty() {
            subject.to_string()
        } else {
            format!("{subject}\n\n{body}")
        };

        let branch_hint = extract_branch_hint(refs_raw);
        let (files, insertions, deletions) = parse_numstat_z(numstat_raw);

        commits.push(ParsedCommit {
            commit_hash: commit_hash.to_string(),
            short_hash,
            author_name,
            author_email,
            author_date,
            committer_date,
            parent_hashes,
            is_merge,
            message,
            branch_hint,
            insertions,
            deletions,
            files,
        });
    }
    commits
}

fn extract_branch_hint(refs_raw: &str) -> Option<String> {
    if refs_raw.is_empty() {
        return None;
    }
    for part in refs_raw.split(',') {
        let trimmed = part.trim();
        if let Some(rest) = trimmed.strip_prefix("HEAD -> ") {
            return Some(rest.trim().to_string());
        }
        if !trimmed.starts_with("tag:") && !trimmed.is_empty() && trimmed != "HEAD" {
            return Some(trimmed.to_string());
        }
    }
    None
}

fn parse_numstat_z(raw: &str) -> (Vec<ParsedCommitFile>, i64, i64) {
    let mut files = Vec::new();
    let mut total_ins = 0i64;
    let mut total_del = 0i64;

    let tokens: Vec<&str> = raw.split('\0').collect();
    let mut i = 0;
    while i < tokens.len() {
        let token = tokens[i].trim_start_matches('\n');
        if token.is_empty() {
            i += 1;
            continue;
        }

        let cols: Vec<&str> = token.split('\t').collect();
        if cols.len() >= 3 {
            let (ins, del, is_binary) = if cols[0] == "-" || cols[1] == "-" {
                (0, 0, true)
            } else {
                (
                    cols[0].parse::<i64>().unwrap_or(0),
                    cols[1].parse::<i64>().unwrap_or(0),
                    false,
                )
            };

            let file_path = if cols[2].is_empty() && i + 2 < tokens.len() {
                // Rename entry in -z mode emits empty path followed by old and new NUL tokens.
                let old_path = tokens[i + 1];
                let new_path = tokens[i + 2];
                i += 2;
                format!("{old_path} -> {new_path}")
            } else {
                cols[2].to_string()
            };

            total_ins += ins;
            total_del += del;
            files.push(ParsedCommitFile {
                file_path,
                change_status: "modified".to_string(),
                insertions: ins,
                deletions: del,
                is_binary,
            });
        }
        i += 1;
    }

    (files, total_ins, total_del)
}

pub fn inspect_uncommitted_status(repo_path: &Path) -> Result<Vec<UncommittedFile>, AppError> {
    let raw = run_git_bytes(repo_path, &["status", "--porcelain=v1", "-z"])?;
    if raw.is_empty() {
        return Ok(Vec::new());
    }

    let text = String::from_utf8_lossy(&raw);
    let tokens: Vec<&str> = text.split('\0').collect();
    let mut files = Vec::new();
    let mut i = 0;

    while i < tokens.len() {
        let entry = tokens[i];
        if entry.len() < 4 {
            i += 1;
            continue;
        }

        let bytes = entry.as_bytes();
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        let path = &entry[3..];

        let category = match (x, y) {
            ('?', '?') => "untracked",
            ('A', _) | (_, 'A') => "added",
            ('D', _) | (_, 'D') => "deleted",
            ('R', _) | (_, 'R') => "renamed",
            _ => "modified",
        };

        files.push(UncommittedFile {
            file_path: path.to_string(),
            index_status: x.to_string(),
            worktree_status: y.to_string(),
            category: category.to_string(),
        });

        // Renames/copies in porcelain -z consume an extra NUL-separated source path token.
        if x == 'R' || x == 'C' || y == 'R' || y == 'C' {
            i += 2;
        } else {
            i += 1;
        }
    }

    Ok(files)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn scans_commits_with_spaces_in_filenames_and_uncommitted_status() {
        let dir = TempDir::new().unwrap();
        let root = dir.path();

        Command::new("git")
            .args(["init", "-b", "main"])
            .current_dir(root)
            .output()
            .unwrap();
        Command::new("git")
            .args(["config", "user.email", "dev@example.com"])
            .current_dir(root)
            .output()
            .unwrap();
        Command::new("git")
            .args(["config", "user.name", "Dev Tester"])
            .current_dir(root)
            .output()
            .unwrap();

        std::fs::write(root.join("my file.txt"), "line 1\nline 2\n").unwrap();
        Command::new("git")
            .args(["add", "my file.txt"])
            .current_dir(root)
            .output()
            .unwrap();
        Command::new("git")
            .args(["commit", "-m", "feat: add file with spaces"])
            .current_dir(root)
            .output()
            .unwrap();

        let commits = scan_commit_history(root, None, None, 50).unwrap();
        assert_eq!(commits.len(), 1);
        assert_eq!(commits[0].message, "feat: add file with spaces");
        assert_eq!(commits[0].insertions, 2);
        assert_eq!(commits[0].files.len(), 1);
        assert_eq!(commits[0].files[0].file_path, "my file.txt");

        std::fs::write(root.join("untracked note.md"), "wip").unwrap();
        let uncommitted = inspect_uncommitted_status(root).unwrap();
        assert_eq!(uncommitted.len(), 1);
        assert_eq!(uncommitted[0].file_path, "untracked note.md");
        assert_eq!(uncommitted[0].category, "untracked");
    }
}
