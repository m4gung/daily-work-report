use std::collections::BTreeMap;

use crate::models::{CommitRecord, ReportActivity, ReportSection};

pub fn classify_commit(commit: &CommitRecord) -> &'static str {
    let subject = commit.message.lines().next().unwrap_or("").trim();
    let lower = subject.to_lowercase();

    if let Some(prefix) = extract_conventional_prefix(&lower) {
        return match prefix {
            "feat" => "Feature Development",
            "fix" => "Bug Fixing",
            "refactor" => "Refactoring",
            "test" => "Testing",
            "docs" => "Documentation",
            "perf" => "Performance Optimization",
            "security" | "sec" => "Security Improvement",
            "build" | "ci" => "DevOps / Infrastructure",
            "chore" => "Maintenance",
            _ => "Unclassified",
        };
    }

    if lower.contains("test") || lower.contains("spec") {
        return "Testing";
    }
    if lower.contains("fix") || lower.contains("bug") || lower.contains("hotfix") {
        return "Bug Fixing";
    }
    if lower.contains("refactor") || lower.contains("cleanup") {
        return "Refactoring";
    }
    if lower.contains("doc") || lower.contains("readme") {
        return "Documentation";
    }
    if lower.contains("migration") || lower.contains("schema") || lower.contains("sql") {
        return "Database Development";
    }
    if lower.contains("api") || lower.contains("endpoint") {
        return "API Integration";
    }
    if lower.contains("deploy") || lower.contains("docker") || lower.contains("ci") {
        return "DevOps / Infrastructure";
    }
    if lower.contains("research") || lower.contains("investigate") || lower.contains("spike") {
        return "Research / Investigation";
    }

    // Do not guess when commit message is ambiguous.
    "Unclassified"
}

fn extract_conventional_prefix(lower_subject: &str) -> Option<&str> {
    let colon_idx = lower_subject.find(':')?;
    let head = &lower_subject[..colon_idx];
    let clean = head.split('(').next()?.trim().trim_end_matches('!');
    if clean.is_empty() || clean.contains(' ') {
        return None;
    }
    Some(clean)
}

pub fn build_deterministic_sections(
    report_id: &str,
    template_type: &str,
    language: &str,
    start_date: &str,
    end_date: &str,
    commits: &[CommitRecord],
) -> (Vec<ReportSection>, Vec<ReportActivity>, String) {
    let is_id = language == "id";

    let mut by_repo: BTreeMap<String, Vec<&CommitRecord>> = BTreeMap::new();
    for commit in commits {
        by_repo
            .entry(commit.repository_name.clone())
            .or_default()
            .push(commit);
    }

    let mut activities = Vec::new();
    for (idx, commit) in commits.iter().enumerate() {
        let subject = commit.message.lines().next().unwrap_or("").trim();
        let category = classify_commit(commit).to_string();
        activities.push(ReportActivity {
            id: uuid::Uuid::new_v4().to_string(),
            report_id: report_id.to_string(),
            section_id: None,
            repository_id: Some(commit.repository_id.clone()),
            repository_name: Some(commit.repository_name.clone()),
            source_type: "git".to_string(),
            source_ref_id: Some(commit.commit_hash.clone()),
            category,
            description: format!("[{}] {}", commit.short_hash, subject),
            is_included: true,
            sort_order: idx as i64,
        });
    }

    let summary_text = if commits.is_empty() {
        if is_id {
            format!(
                "Tidak ada aktivitas commit Git yang ditemukan untuk periode {} sampai {}.",
                start_date, end_date
            )
        } else {
            format!(
                "No Git commit activity was found for the period {} to {}.",
                start_date, end_date
            )
        }
    } else if is_id {
        format!(
            "Tercatat {} commit pada {} proyek selama periode {} sampai {}.",
            commits.len(),
            by_repo.len(),
            start_date,
            end_date
        )
    } else {
        format!(
            "Recorded {} commits across {} projects for the period {} to {}.",
            commits.len(),
            by_repo.len(),
            start_date,
            end_date
        )
    };

    let activities_html = if by_repo.is_empty() {
        format!("<p>{}</p>", summary_text)
    } else {
        let mut html = String::new();
        for (repo_name, repo_commits) in &by_repo {
            html.push_str(&format!("<h3>{}</h3><ul>", escape_html(repo_name)));
            for commit in repo_commits {
                let subject = commit.message.lines().next().unwrap_or("").trim();
                let category = classify_commit(commit);
                html.push_str(&format!(
                    "<li><strong>[{}]</strong> {} <em>({})</em></li>",
                    escape_html(category),
                    escape_html(subject),
                    escape_html(&commit.short_hash)
                ));
            }
            html.push_str("</ul>");
        }
        html
    };

    if template_type == "standup_markdown" {
        return build_standup_markdown_sections(report_id, commits);
    }

    let section_defs: Vec<(&str, &str, String)> = match template_type {
        "technical" => vec![
            (
                "summary",
                if is_id { "Ringkasan Teknis" } else { "Technical Summary" },
                format!("<p>{}</p>", escape_html(&summary_text)),
            ),
            (
                "implementation",
                if is_id { "Implementasi & Aktivitas" } else { "Technical Implementation" },
                activities_html.clone(),
            ),
            (
                "issues",
                if is_id { "Kendala Teknis" } else { "Technical Issues" },
                if is_id {
                    "<p>Tidak ada kendala tercatat.</p>".to_string()
                } else {
                    "<p>No technical issues recorded.</p>".to_string()
                },
            ),
            (
                "results",
                if is_id { "Hasil Teknis" } else { "Technical Results" },
                if is_id {
                    "<p>Perubahan kode tercatat pada riwayat Git lokal.</p>".to_string()
                } else {
                    "<p>Code changes recorded in local Git history.</p>".to_string()
                },
            ),
        ],
        "management" => vec![
            (
                "executive_summary",
                if is_id { "Ringkasan Eksekutif" } else { "Executive Summary" },
                format!("<p>{}</p>", escape_html(&summary_text)),
            ),
            (
                "completed_tasks",
                if is_id { "Pekerjaan Selesai" } else { "Completed Tasks" },
                activities_html.clone(),
            ),
            (
                "risks",
                if is_id { "Risiko & Hambatan" } else { "Issues and Risks" },
                if is_id {
                    "<p>Belum ada hambatan yang dilaporkan.</p>".to_string()
                } else {
                    "<p>No blockers reported.</p>".to_string()
                },
            ),
            (
                "next_steps",
                if is_id { "Langkah Berikutnya" } else { "Next Steps" },
                if is_id {
                    "<p>Lanjutkan pekerjaan sesuai prioritas sprint.</p>".to_string()
                } else {
                    "<p>Continue work according to sprint priorities.</p>".to_string()
                },
            ),
        ],
        _ => vec![
            (
                "summary",
                if is_id { "Ringkasan" } else { "Summary" },
                format!("<p>{}</p>", escape_html(&summary_text)),
            ),
            (
                "activities",
                if is_id { "Aktivitas Proyek" } else { "Project Activities" },
                activities_html.clone(),
            ),
            (
                "results",
                if is_id { "Hasil" } else { "Results" },
                if is_id {
                    "<p>Seluruh aktivitas berdasarkan bukti commit Git terverifikasi.</p>".to_string()
                } else {
                    "<p>All listed work is derived from verified Git commit history.</p>".to_string()
                },
            ),
            (
                "blockers",
                if is_id { "Hambatan" } else { "Blockers" },
                if is_id {
                    "<p>Tidak ada hambatan.</p>".to_string()
                } else {
                    "<p>None.</p>".to_string()
                },
            ),
            (
                "next_plan",
                if is_id { "Rencana Besok" } else { "Next-day Plan" },
                if is_id {
                    "<p>Melanjutkan pengembangan dan pengujian fitur berikutnya.</p>".to_string()
                } else {
                    "<p>Continue development and testing of upcoming tasks.</p>".to_string()
                },
            ),
        ],
    };

    let sections: Vec<ReportSection> = section_defs
        .into_iter()
        .enumerate()
        .map(|(idx, (key, title, content))| ReportSection {
            id: uuid::Uuid::new_v4().to_string(),
            report_id: report_id.to_string(),
            repository_id: None,
            section_key: key.to_string(),
            title: title.to_string(),
            content,
            sort_order: idx as i64,
            is_manually_edited: false,
        })
        .collect();

    let combined_html = sections
        .iter()
        .map(|s| format!("<h2>{}</h2>{}", escape_html(&s.title), s.content))
        .collect::<Vec<_>>()
        .join("\n");

    (sections, activities, combined_html)
}

fn build_standup_markdown_sections(
    report_id: &str,
    commits: &[CommitRecord],
) -> (Vec<ReportSection>, Vec<ReportActivity>, String) {
    let mut activities = Vec::new();
    let mut completed_items_html = String::new();

    if commits.is_empty() {
        completed_items_html.push_str(
            "<li>[Tasks completed based on the plan or unexpected plan]</li>",
        );
    } else {
        for (idx, commit) in commits.iter().enumerate() {
            let subject = commit.message.lines().next().unwrap_or("").trim();
            let category = classify_commit(commit).to_string();
            activities.push(ReportActivity {
                id: uuid::Uuid::new_v4().to_string(),
                report_id: report_id.to_string(),
                section_id: None,
                repository_id: Some(commit.repository_id.clone()),
                repository_name: Some(commit.repository_name.clone()),
                source_type: "git".to_string(),
                source_ref_id: Some(commit.commit_hash.clone()),
                category: category.clone(),
                description: format!("[{}] {}", commit.short_hash, subject),
                is_included: true,
                sort_order: idx as i64,
            });
            completed_items_html.push_str(&format!(
                "<li>[{}] {} ({})</li>",
                escape_html(&commit.repository_name),
                escape_html(subject),
                escape_html(&commit.short_hash)
            ));
        }
    }

    let defs = vec![
        (
            "yesterday",
            "✅ What I did yesterday:",
            "<ul><li>[List tasks or achievements from completed daily reports]</li></ul>"
                .to_string(),
        ),
        (
            "today_plan",
            "🎯 What I plan to do today:",
            "<ul><li>[Add today's planned tasks]</li></ul>".to_string(),
        ),
        (
            "completed",
            "☑️ Completed:",
            format!("<ul>{}</ul>", completed_items_html),
        ),
        (
            "blockers",
            "⚠️ Blockers or Issues:",
            "<ul><li>[Any obstacles or problems encountered]</li></ul>".to_string(),
        ),
    ];

    let sections: Vec<ReportSection> = defs
        .into_iter()
        .enumerate()
        .map(|(idx, (key, title, content))| ReportSection {
            id: uuid::Uuid::new_v4().to_string(),
            report_id: report_id.to_string(),
            repository_id: None,
            section_key: key.to_string(),
            title: title.to_string(),
            content,
            sort_order: idx as i64,
            is_manually_edited: false,
        })
        .collect();

    let mut combined_html = sections
        .iter()
        .map(|s| {
            let mut parts = s.title.splitn(2, ' ');
            let emoji = parts.next().unwrap_or("");
            let label = parts.next().unwrap_or(&s.title);
            format!("<p>{} <strong>{}</strong></p>{}", emoji, escape_html(label), s.content)
        })
        .collect::<Vec<_>>()
        .join("\n");

    combined_html.push_str("\n<hr>\n<p><em>Please update this task with your daily report</em></p>");

    (sections, activities, combined_html)
}

fn escape_html(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_commit(msg: &str) -> CommitRecord {
        CommitRecord {
            id: "1".to_string(),
            repository_id: "r1".to_string(),
            repository_name: "devreport".to_string(),
            commit_hash: "1234567890abcdef".to_string(),
            short_hash: "1234567".to_string(),
            message: msg.to_string(),
            author_name: "Dev".to_string(),
            author_email: "dev@example.com".to_string(),
            author_date: "2026-12-13T10:00:00+08:00".to_string(),
            committer_date: "2026-12-13T10:00:00+08:00".to_string(),
            branch_name: Some("main".to_string()),
            parent_hashes: vec![],
            is_merge: false,
            insertions: 10,
            deletions: 2,
            files: vec![],
        }
    }

    #[test]
    fn classifies_conventional_and_ambiguous_commits() {
        assert_eq!(
            classify_commit(&sample_commit("feat(ui): add report editor")),
            "Feature Development"
        );
        assert_eq!(
            classify_commit(&sample_commit("fix: resolve timezone boundary")),
            "Bug Fixing"
        );
        assert_eq!(
            classify_commit(&sample_commit("wip updates")),
            "Unclassified"
        );
    }

    #[test]
    fn builds_deterministic_report_without_ai() {
        let commits = vec![sample_commit("feat: build report engine")];
        let (sections, activities, html) = build_deterministic_sections(
            "rep-1",
            "daily",
            "id",
            "2026-12-13",
            "2026-12-13",
            &commits,
        );

        assert_eq!(sections.len(), 5);
        assert_eq!(activities.len(), 1);
        assert_eq!(activities[0].category, "Feature Development");
        assert!(html.contains("devreport"));
        assert!(html.contains("build report engine"));
    }

    #[test]
    fn builds_standup_markdown_template() {
        let commits = vec![sample_commit("feat: add standup template")];
        let (sections, _activities, html) = build_deterministic_sections(
            "rep-2",
            "standup_markdown",
            "en",
            "2026-12-14",
            "2026-12-14",
            &commits,
        );

        assert_eq!(sections.len(), 4);
        let md = crate::export::html_to_markdown(&html);
        assert!(md.contains("✅ **What I did yesterday:**"));
        assert!(md.contains("🎯 **What I plan to do today:**"));
        assert!(md.contains("☑️ **Completed:**"));
        assert!(md.contains("⚠️ **Blockers or Issues:**"));
        assert!(md.contains("* * *"));
        assert!(md.contains("_Please update this task with your daily report_"));
    }
}
