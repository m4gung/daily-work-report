use std::path::Path;
use std::process::Command;

use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::git::analyzer::inspect_uncommitted_status;
use crate::models::UncommittedFile;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitBranchInfo {
    pub name: String,
    pub is_current: bool,
    pub is_remote: bool,
    pub upstream: Option<String>,
    pub last_commit_short: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStashEntry {
    pub index: usize,
    pub reference: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitWorkspaceStatus {
    pub branch: Option<String>,
    pub files: Vec<UncommittedFile>,
    pub branches: Vec<GitBranchInfo>,
    pub stashes: Vec<GitStashEntry>,
    pub remotes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitGraphCommit {
    pub commit_hash: String,
    pub short_hash: String,
    pub parent_hashes: Vec<String>,
    pub author_name: String,
    pub author_email: String,
    pub author_date: String,
    pub committer_name: String,
    pub committer_email: String,
    pub committer_date: String,
    pub refs: Vec<String>,
    pub subject: String,
    pub body: String,
    pub is_merge: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitFileChange {
    pub file_path: String,
    pub change_status: String,
    pub insertions: i64,
    pub deletions: i64,
    pub is_binary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitDetails {
    pub commit: GitGraphCommit,
    pub files: Vec<GitCommitFileChange>,
}

fn run_git_cmd(repo_path: &Path, args: &[&str]) -> Result<String, AppError> {
    let output = Command::new("git")
        .current_dir(repo_path)
        .env("GIT_TERMINAL_PROMPT", "0")
        .args(args)
        .output()
        .map_err(|e| AppError::GitError(format!("Failed to execute git: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        return Err(AppError::GitError(if stderr.is_empty() {
            stdout
        } else {
            stderr
        }));
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

pub fn clone_repository(url: &str, target_dir: &Path) -> Result<(), AppError> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://")
        && !trimmed.starts_with("http://")
        && !trimmed.starts_with("git@")
        && !trimmed.starts_with("ssh://")
    {
        return Err(AppError::GitError(
            "Clone URL must use https://, http://, ssh://, or git@".to_string(),
        ));
    }

    let output = Command::new("git")
        .env("GIT_TERMINAL_PROMPT", "0")
        .args(["clone", trimmed, &target_dir.display().to_string()])
        .output()
        .map_err(|e| AppError::GitError(format!("Failed to run git clone: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(AppError::GitError(stderr));
    }
    Ok(())
}

pub fn get_workspace_status(repo_path: &Path) -> Result<GitWorkspaceStatus, AppError> {
    let files = inspect_uncommitted_status(repo_path)?;

    let branch_out = run_git_cmd(repo_path, &["symbolic-ref", "--short", "HEAD"]).ok();
    let branch = branch_out.map(|b| b.trim().to_string()).filter(|b| !b.is_empty());

    let raw_branches = run_git_cmd(
        repo_path,
        &[
            "for-each-ref",
            "--format=%(HEAD)%09%(refname:short)%09%(upstream:short)%09%(objectname:short)",
            "refs/heads",
            "refs/remotes",
        ],
    )
    .unwrap_or_default();

    let mut branches = Vec::new();
    for line in raw_branches.lines() {
        let cols: Vec<&str> = line.split('\t').collect();
        if cols.len() >= 4 {
            let is_current = cols[0].trim() == "*";
            let name = cols[1].trim().to_string();
            if name.ends_with("/HEAD") {
                continue;
            }
            let upstream = if cols[2].trim().is_empty() {
                None
            } else {
                Some(cols[2].trim().to_string())
            };
            let is_remote = name.contains('/') && upstream.is_none() && !is_current;
            branches.push(GitBranchInfo {
                name,
                is_current,
                is_remote,
                upstream,
                last_commit_short: cols[3].trim().to_string(),
            });
        }
    }

    let raw_stashes = run_git_cmd(repo_path, &["stash", "list", "--format=%gd%x09%gs"])
        .unwrap_or_default();
    let stashes = raw_stashes
        .lines()
        .enumerate()
        .filter_map(|(idx, line)| {
            let mut parts = line.splitn(2, '\t');
            let reference = parts.next()?.trim().to_string();
            let message = parts.next().unwrap_or("").trim().to_string();
            Some(GitStashEntry {
                index: idx,
                reference,
                message,
            })
        })
        .collect();

    let remotes_raw = run_git_cmd(repo_path, &["remote"]).unwrap_or_default();
    let remotes = remotes_raw
        .lines()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .collect();

    Ok(GitWorkspaceStatus {
        branch,
        files,
        branches,
        stashes,
        remotes,
    })
}

pub fn get_file_diff(repo_path: &Path, file_path: &str, staged: bool) -> Result<String, AppError> {
    let args = if staged {
        vec!["diff", "--cached", "--", file_path]
    } else {
        vec!["diff", "--", file_path]
    };
    let diff = run_git_cmd(repo_path, &args)?;
    if diff.trim().is_empty() && !staged {
        // Untracked files have no git diff yet; read preview safely if text.
        let full = repo_path.join(file_path);
        if full.is_file() {
            let bytes = std::fs::read(&full)?;
            if bytes.len() > 200_000 {
                return Ok("File too large to preview (>200 KB).".to_string());
            }
            if bytes.contains(&0) {
                return Ok("Binary file (no text diff available).".to_string());
            }
            let text = String::from_utf8_lossy(&bytes);
            let formatted = text
                .lines()
                .map(|l| format!("+{l}"))
                .collect::<Vec<_>>()
                .join("\n");
            return Ok(format!("--- /dev/null\n+++ b/{file_path}\n{formatted}"));
        }
    }
    Ok(diff)
}

pub fn stage_files(repo_path: &Path, paths: &[String], all: bool) -> Result<(), AppError> {
    if all {
        run_git_cmd(repo_path, &["add", "-A"])?;
        return Ok(());
    }
    if paths.is_empty() {
        return Ok(());
    }
    let mut args = vec!["add", "--"];
    for p in paths {
        args.push(p.as_str());
    }
    run_git_cmd(repo_path, &args)?;
    Ok(())
}

pub fn unstage_files(repo_path: &Path, paths: &[String], all: bool) -> Result<(), AppError> {
    if all {
        run_git_cmd(repo_path, &["reset", "HEAD"])?;
        return Ok(());
    }
    if paths.is_empty() {
        return Ok(());
    }
    let mut args = vec!["reset", "HEAD", "--"];
    for p in paths {
        args.push(p.as_str());
    }
    run_git_cmd(repo_path, &args)?;
    Ok(())
}

pub fn discard_file_changes(repo_path: &Path, file_path: &str, is_untracked: bool) -> Result<(), AppError> {
    if is_untracked {
        run_git_cmd(repo_path, &["clean", "-f", "--", file_path])?;
    } else {
        run_git_cmd(repo_path, &["checkout", "--", file_path])?;
    }
    Ok(())
}

pub fn create_commit(repo_path: &Path, message: &str, amend: bool) -> Result<String, AppError> {
    let trimmed = message.trim();
    if trimmed.is_empty() {
        return Err(AppError::GitError("Commit message cannot be empty".to_string()));
    }
    if amend {
        run_git_cmd(repo_path, &["commit", "--amend", "-m", trimmed])
    } else {
        run_git_cmd(repo_path, &["commit", "-m", trimmed])
    }
}

pub fn create_branch(repo_path: &Path, name: &str, checkout: bool) -> Result<(), AppError> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.contains(' ') {
        return Err(AppError::GitError("Invalid branch name".to_string()));
    }
    if checkout {
        run_git_cmd(repo_path, &["checkout", "-b", trimmed])?;
    } else {
        run_git_cmd(repo_path, &["branch", trimmed])?;
    }
    Ok(())
}

pub fn checkout_branch(repo_path: &Path, name: &str) -> Result<(), AppError> {
    run_git_cmd(repo_path, &["checkout", name.trim()])?;
    Ok(())
}

pub fn delete_branch(repo_path: &Path, name: &str, force: bool) -> Result<(), AppError> {
    let flag = if force { "-D" } else { "-d" };
    run_git_cmd(repo_path, &["branch", flag, name.trim()])?;
    Ok(())
}

pub fn sync_remote(repo_path: &Path, action: &str) -> Result<String, AppError> {
    match action {
        "fetch" => run_git_cmd(repo_path, &["fetch", "--all", "--prune"]),
        "pull" => run_git_cmd(repo_path, &["pull"]),
        "push" => run_git_cmd(repo_path, &["push"]),
        other => Err(AppError::GitError(format!("Unsupported remote action: {other}"))),
    }
}

pub fn manage_stash(
    repo_path: &Path,
    action: &str,
    message: Option<&str>,
    stash_ref: Option<&str>,
    include_untracked: bool,
) -> Result<String, AppError> {
    match action {
        "push" => {
            let mut args = vec!["stash", "push"];
            if include_untracked {
                args.push("-u");
            }
            if let Some(msg) = message.filter(|m| !m.trim().is_empty()) {
                args.push("-m");
                args.push(msg.trim());
            }
            run_git_cmd(repo_path, &args)
        }
        "apply" => {
            let r = stash_ref.unwrap_or("stash@{0}");
            run_git_cmd(repo_path, &["stash", "apply", r])
        }
        "pop" => {
            let r = stash_ref.unwrap_or("stash@{0}");
            run_git_cmd(repo_path, &["stash", "pop", r])
        }
        "drop" => {
            let r = stash_ref.unwrap_or("stash@{0}");
            run_git_cmd(repo_path, &["stash", "drop", r])
        }
        other => Err(AppError::GitError(format!("Unsupported stash action: {other}"))),
    }
}

pub fn get_commit_graph(
    repo_path: &Path,
    limit: usize,
    search: Option<&str>,
) -> Result<Vec<GitGraphCommit>, AppError> {
    let max_arg = format!("--max-count={}", limit.min(500));
    let mut args = vec![
        "log".to_string(),
        "--all".to_string(),
        "--topo-order".to_string(),
        "--date=iso-strict".to_string(),
        "--format=%x1e%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%cn%x1f%ce%x1f%cI%x1f%D%x1f%s%x1f%b".to_string(),
        max_arg,
    ];

    if let Some(q) = search.map(str::trim).filter(|s| !s.is_empty()) {
        args.push("--regexp-ignore-case".to_string());
        args.push(format!("--grep={q}"));
    }

    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let output = Command::new("git")
        .current_dir(repo_path)
        .env("GIT_TERMINAL_PROMPT", "0")
        .args(&arg_refs)
        .output()
        .map_err(|e| AppError::GitError(format!("Failed to run git log: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        if stderr.contains("does not have any commits yet") {
            return Ok(Vec::new());
        }
        return Err(AppError::GitError(stderr));
    }

    let raw = String::from_utf8_lossy(&output.stdout);
    let mut commits = Vec::new();
    for record in raw.split('\x1e') {
        if record.trim().is_empty() {
            continue;
        }
        if let Some(commit) = parse_graph_commit_record(record) {
            commits.push(commit);
        }
    }
    Ok(commits)
}

fn parse_graph_commit_record(record: &str) -> Option<GitGraphCommit> {
    let mut f = record.splitn(12, '\x1f');
    let commit_hash = f.next()?.trim().to_string();
    if commit_hash.is_empty() {
        return None;
    }
    let short_hash = f.next().unwrap_or("").trim().to_string();
    let parent_hashes: Vec<String> = f
        .next()
        .unwrap_or("")
        .split_whitespace()
        .map(ToString::to_string)
        .collect();
    let author_name = f.next().unwrap_or("").trim().to_string();
    let author_email = f.next().unwrap_or("").trim().to_string();
    let author_date = f.next().unwrap_or("").trim().to_string();
    let committer_name = f.next().unwrap_or("").trim().to_string();
    let committer_email = f.next().unwrap_or("").trim().to_string();
    let committer_date = f.next().unwrap_or("").trim().to_string();
    let refs: Vec<String> = f
        .next()
        .unwrap_or("")
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .collect();
    let subject = f.next().unwrap_or("").trim().to_string();
    let body = f.next().unwrap_or("").trim().to_string();
    let is_merge = parent_hashes.len() > 1;

    Some(GitGraphCommit {
        commit_hash,
        short_hash,
        parent_hashes,
        author_name,
        author_email,
        author_date,
        committer_name,
        committer_email,
        committer_date,
        refs,
        subject,
        body,
        is_merge,
    })
}

pub fn get_commit_details(repo_path: &Path, commit_hash: &str) -> Result<GitCommitDetails, AppError> {
    let meta_out = run_git_cmd(
        repo_path,
        &[
            "show",
            "--no-patch",
            "--date=iso-strict",
            "--format=%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%cn%x1f%ce%x1f%cI%x1f%D%x1f%s%x1f%b",
            commit_hash.trim(),
        ],
    )?;

    let commit = parse_graph_commit_record(&meta_out)
        .ok_or_else(|| AppError::NotFound(format!("Commit not found: {commit_hash}")))?;

    let numstat_out = Command::new("git")
        .current_dir(repo_path)
        .env("GIT_TERMINAL_PROMPT", "0")
        .args([
            "diff-tree",
            "--root",
            "--no-commit-id",
            "--numstat",
            "-r",
            "-z",
            commit_hash.trim(),
        ])
        .output()
        .map_err(|e| AppError::GitError(e.to_string()))?;

    let status_out = Command::new("git")
        .current_dir(repo_path)
        .env("GIT_TERMINAL_PROMPT", "0")
        .args([
            "diff-tree",
            "--root",
            "--no-commit-id",
            "--name-status",
            "-r",
            "-z",
            commit_hash.trim(),
        ])
        .output()
        .map_err(|e| AppError::GitError(e.to_string()))?;

    let mut status_map = std::collections::HashMap::<String, String>::new();
    let status_text = String::from_utf8_lossy(&status_out.stdout);
    let status_tokens: Vec<&str> = status_text.split('\0').collect();
    let mut si = 0;
    while si + 1 < status_tokens.len() {
        let code = status_tokens[si].trim();
        if code.is_empty() {
            si += 1;
            continue;
        }
        if code.starts_with('R') || code.starts_with('C') {
            if si + 2 < status_tokens.len() {
                let renamed = format!("{} -> {}", status_tokens[si + 1], status_tokens[si + 2]);
                status_map.insert(renamed, code[..1].to_string());
                si += 3;
                continue;
            }
        }
        status_map.insert(status_tokens[si + 1].to_string(), code.to_string());
        si += 2;
    }

    let numstat_text = String::from_utf8_lossy(&numstat_out.stdout);
    let num_tokens: Vec<&str> = numstat_text.split('\0').collect();
    let mut files = Vec::new();
    let mut ni = 0;
    while ni < num_tokens.len() {
        let tok = num_tokens[ni].trim_start_matches('\n');
        if tok.is_empty() {
            ni += 1;
            continue;
        }
        let cols: Vec<&str> = tok.split('\t').collect();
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
            let file_path = if cols[2].is_empty() && ni + 2 < num_tokens.len() {
                let old_p = num_tokens[ni + 1];
                let new_p = num_tokens[ni + 2];
                ni += 2;
                format!("{old_p} -> {new_p}")
            } else {
                cols[2].to_string()
            };
            let change_status = status_map
                .get(&file_path)
                .cloned()
                .unwrap_or_else(|| "M".to_string());
            files.push(GitCommitFileChange {
                file_path,
                change_status,
                insertions: ins,
                deletions: del,
                is_binary,
            });
        }
        ni += 1;
    }

    Ok(GitCommitDetails { commit, files })
}

pub fn get_commit_file_diff(
    repo_path: &Path,
    commit_hash: &str,
    file_path: &str,
) -> Result<String, AppError> {
    let target_path = file_path
        .split(" -> ")
        .last()
        .unwrap_or(file_path)
        .trim();
    run_git_cmd(
        repo_path,
        &["show", "--format=", "--patch", commit_hash.trim(), "--", target_path],
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn stages_commits_and_switches_branches() {
        let dir = TempDir::new().unwrap();
        let root = dir.path();

        Command::new("git").args(["init", "-b", "main"]).current_dir(root).output().unwrap();
        Command::new("git").args(["config", "user.email", "dev@example.com"]).current_dir(root).output().unwrap();
        Command::new("git").args(["config", "user.name", "Dev"]).current_dir(root).output().unwrap();

        std::fs::write(root.join("app.rs"), "fn main() {}\n").unwrap();
        stage_files(root, &["app.rs".to_string()], false).unwrap();
        create_commit(root, "feat: initial", false).unwrap();

        create_branch(root, "feature/ui", true).unwrap();
        let status = get_workspace_status(root).unwrap();
        assert_eq!(status.branch.as_deref(), Some("feature/ui"));
        assert_eq!(status.branches.len(), 2);

        let graph = get_commit_graph(root, 20, None).unwrap();
        assert_eq!(graph.len(), 1);
        let details = get_commit_details(root, &graph[0].commit_hash).unwrap();
        assert_eq!(details.files.len(), 1);
        assert_eq!(details.files[0].file_path, "app.rs");
        let diff = get_commit_file_diff(root, &graph[0].commit_hash, "app.rs").unwrap();
        assert!(diff.contains("+fn main() {}"));
    }
}
