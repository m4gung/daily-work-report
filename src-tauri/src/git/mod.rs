pub mod analyzer;
pub mod client;

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::database::NewRepositoryRecord;
use crate::error::AppError;
use crate::models::GitEnvironmentStatus;

const IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    "build",
    ".next",
    ".venv",
    "venv",
    "__pycache__",
];

fn run_git(repo_path: Option<&Path>, args: &[&str]) -> Result<std::process::Output, AppError> {
    let mut cmd = Command::new("git");
    if let Some(dir) = repo_path {
        cmd.current_dir(dir);
    }
    // Prevent interactive credential prompts from hanging background scans.
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    cmd.args(args);
    cmd.output()
        .map_err(|e| AppError::GitError(format!("Failed to execute git: {e}")))
}

pub fn check_git_executable() -> GitEnvironmentStatus {
    match run_git(None, &["--version"]) {
        Ok(output) if output.status.success() => {
            let version = String::from_utf8_lossy(&output.stdout).trim().to_string();
            GitEnvironmentStatus {
                available: true,
                version: Some(version),
                error: None,
            }
        }
        Ok(output) => GitEnvironmentStatus {
            available: false,
            version: None,
            error: Some(String::from_utf8_lossy(&output.stderr).trim().to_string()),
        },
        Err(err) => GitEnvironmentStatus {
            available: false,
            version: None,
            error: Some(err.to_string()),
        },
    }
}

pub fn inspect_repository(repo_path: &Path) -> Result<NewRepositoryRecord, AppError> {
    let top_level = run_git(Some(repo_path), &["rev-parse", "--show-toplevel"])?;
    if !top_level.status.success() {
        return Err(AppError::NotGitRepository(repo_path.display().to_string()));
    }

    let resolved_root = PathBuf::from(String::from_utf8_lossy(&top_level.stdout).trim());
    let canonical_root = std::fs::canonicalize(&resolved_root).unwrap_or(resolved_root);

    let name = canonical_root
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unnamed-repo")
        .to_string();

    let git_dir_out = run_git(Some(&canonical_root), &["rev-parse", "--git-dir"])?;
    let git_common_out = run_git(Some(&canonical_root), &["rev-parse", "--git-common-dir"])?;
    let is_worktree = if git_dir_out.status.success() && git_common_out.status.success() {
        let gdir = String::from_utf8_lossy(&git_dir_out.stdout)
            .trim()
            .to_string();
        let gcommon = String::from_utf8_lossy(&git_common_out.stdout)
            .trim()
            .to_string();
        gdir != gcommon && gdir.contains("worktrees")
    } else {
        false
    };

    let branch_out = run_git(Some(&canonical_root), &["symbolic-ref", "--short", "HEAD"])?;
    let (current_branch, is_detached_head) = if branch_out.status.success() {
        let branch = String::from_utf8_lossy(&branch_out.stdout)
            .trim()
            .to_string();
        (Some(branch), false)
    } else {
        let sha_out = run_git(Some(&canonical_root), &["rev-parse", "--short", "HEAD"])?;
        if sha_out.status.success() {
            let short_sha = String::from_utf8_lossy(&sha_out.stdout).trim().to_string();
            (Some(format!("HEAD ({short_sha})")), true)
        } else {
            // Unborn HEAD (freshly initialized repository with no commits yet).
            (None, false)
        }
    };

    let remotes_out = run_git(Some(&canonical_root), &["remote"])?;
    let remote_count = if remotes_out.status.success() {
        String::from_utf8_lossy(&remotes_out.stdout)
            .lines()
            .filter(|l| !l.trim().is_empty())
            .count() as i64
    } else {
        0
    };

    // Use ASCII unit separator so commit subjects with pipes or spaces parse cleanly.
    let log_out = run_git(
        Some(&canonical_root),
        &["log", "-1", "--format=%H%x1f%s%x1f%aI"],
    )?;

    let (last_commit_hash, last_commit_message, last_commit_date, status_message) =
        if log_out.status.success() {
            let raw = String::from_utf8_lossy(&log_out.stdout);
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                (None, None, None, Some("No commits yet".to_string()))
            } else {
                let mut parts = trimmed.splitn(3, '\x1f');
                let hash = parts.next().map(|s| s.to_string());
                let msg = parts.next().map(|s| s.to_string());
                let date = parts.next().map(|s| s.to_string());
                (hash, msg, date, None)
            }
        } else {
            (None, None, None, Some("No commits yet".to_string()))
        };

    Ok(NewRepositoryRecord {
        name,
        path: canonical_root.display().to_string(),
        current_branch,
        is_detached_head,
        is_worktree,
        remote_count,
        last_commit_hash,
        last_commit_message,
        last_commit_date,
        health_status: "healthy".to_string(),
        status_message,
    })
}

pub fn discover_repositories(root: &Path, max_depth: usize) -> Vec<PathBuf> {
    let mut found = Vec::new();
    let mut seen = HashSet::new();
    walk_dir(root, 0, max_depth, &mut seen, &mut found);
    found.sort();
    found
}

fn walk_dir(
    dir: &Path,
    depth: usize,
    max_depth: usize,
    seen: &mut HashSet<PathBuf>,
    found: &mut Vec<PathBuf>,
) {
    if depth > max_depth {
        return;
    }

    let git_marker = dir.join(".git");
    if git_marker.exists() {
        if let Ok(canonical) = std::fs::canonicalize(dir) {
            if seen.insert(canonical.clone()) {
                found.push(canonical);
            }
        }
        return;
    }

    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };

    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };

        if !file_type.is_dir() {
            continue;
        }

        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };

        if IGNORED_DIRS.contains(&name) || name.starts_with('.') {
            continue;
        }

        walk_dir(&path, depth + 1, max_depth, seen, found);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn init_repo(dir: &Path, with_commit: bool) {
        Command::new("git")
            .args(["init", "-b", "main"])
            .current_dir(dir)
            .output()
            .unwrap();

        if with_commit {
            Command::new("git")
                .args(["config", "user.email", "dev@example.com"])
                .current_dir(dir)
                .output()
                .unwrap();
            Command::new("git")
                .args(["config", "user.name", "Dev"])
                .current_dir(dir)
                .output()
                .unwrap();
            std::fs::write(dir.join("README.md"), "# Test").unwrap();
            Command::new("git")
                .args(["add", "README.md"])
                .current_dir(dir)
                .output()
                .unwrap();
            Command::new("git")
                .args(["commit", "-m", "feat: initial commit"])
                .current_dir(dir)
                .output()
                .unwrap();
        }
    }

    #[test]
    fn checks_git_executable() {
        let status = check_git_executable();
        assert!(status.available);
        assert!(status.version.is_some());
    }

    #[test]
    fn inspects_and_discovers_repositories() {
        let root = TempDir::new().unwrap();
        let repo_a = root.path().join("repo-a");
        let repo_b = root.path().join("nested").join("repo-b");
        std::fs::create_dir_all(&repo_a).unwrap();
        std::fs::create_dir_all(&repo_b).unwrap();

        init_repo(&repo_a, true);
        init_repo(&repo_b, false);

        let discovered = discover_repositories(root.path(), 4);
        assert_eq!(discovered.len(), 2);

        let info_a = inspect_repository(&repo_a).unwrap();
        assert_eq!(info_a.name, "repo-a");
        assert_eq!(info_a.current_branch.as_deref(), Some("main"));
        assert_eq!(
            info_a.last_commit_message.as_deref(),
            Some("feat: initial commit")
        );
        assert_eq!(info_a.health_status, "healthy");

        let info_b = inspect_repository(&repo_b).unwrap();
        assert_eq!(info_b.name, "repo-b");
        assert!(info_b.last_commit_hash.is_none());
    }
}
