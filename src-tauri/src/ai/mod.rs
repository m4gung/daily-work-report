use serde::Serialize;

use crate::error::AppError;
use crate::models::{AiProviderConfig, CommitRecord};
use crate::services::report_engine::classify_commit;

const KEYRING_SERVICE: &str = "com.devreport.ai";

pub fn store_api_key(provider_id: &str, api_key: &str) -> Result<(), AppError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, provider_id)
        .map_err(|e| AppError::SecretError(e.to_string()))?;
    entry
        .set_password(api_key)
        .map_err(|e| AppError::SecretError(e.to_string()))
}

pub fn load_api_key(provider_id: &str) -> Result<Option<String>, AppError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, provider_id)
        .map_err(|e| AppError::SecretError(e.to_string()))?;
    match entry.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(AppError::SecretError(e.to_string())),
    }
}

pub fn delete_api_key(provider_id: &str) -> Result<(), AppError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, provider_id)
        .map_err(|e| AppError::SecretError(e.to_string()))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(AppError::SecretError(e.to_string())),
    }
}

pub fn has_stored_api_key(provider_id: &str) -> bool {
    matches!(load_api_key(provider_id), Ok(Some(k)) if !k.trim().is_empty())
}

#[derive(Serialize)]
struct ChatCompletionRequest {
    model: String,
    temperature: f64,
    max_tokens: i64,
    messages: Vec<ChatMessage>,
}

#[derive(Serialize)]
struct ChatMessage {
    role: String,
    content: String,
}

fn clean_ai_html(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(after_open) = trimmed.strip_prefix("```") {
        let without_lang = after_open
            .split_once('\n')
            .map(|(_, rest)| rest)
            .unwrap_or(after_open);
        if let Some(stripped) = without_lang.strip_suffix("```") {
            return stripped.trim().to_string();
        }
    }
    trimmed.to_string()
}
fn extract_completion_text(raw_body: &str) -> Result<String, AppError> {
    let json: serde_json::Value = serde_json::from_str(raw_body).map_err(|e| {
        let preview: String = raw_body.chars().take(240).collect();
        AppError::AiError(format!("Invalid provider response ({e}): {preview}"))
    })?;

    if let Some(err_obj) = json.get("error") {
        let msg = err_obj
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or_else(|| err_obj.as_str().unwrap_or("Unknown provider error"));
        let code = err_obj
            .get("code")
            .and_then(|v| v.as_i64())
            .map(|c| format!(" (code {c})"))
            .unwrap_or_default();
        return Err(AppError::AiError(format!("Provider error{code}: {msg}")));
    }

    let first_choice = json
        .get("choices")
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.first())
        .ok_or_else(|| {
            let preview: String = raw_body.chars().take(240).collect();
            AppError::AiError(format!("Provider response missing choices: {preview}"))
        })?;

    let message = first_choice.get("message").unwrap_or(&serde_json::Value::Null);

    let content_text = match message.get("content") {
        Some(serde_json::Value::String(s)) => s.clone(),
        Some(serde_json::Value::Array(parts)) => parts
            .iter()
            .filter_map(|p| p.get("text").and_then(|t| t.as_str()))
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    };

    if !content_text.trim().is_empty() {
        return Ok(clean_ai_html(&content_text));
    }

    // Some reasoning models return null content when max_tokens is exhausted or put text in reasoning.
    let reasoning_text = message
        .get("reasoning")
        .or_else(|| message.get("reasoning_content"))
        .and_then(|v| v.as_str())
        .unwrap_or("");

    if !reasoning_text.trim().is_empty() {
        return Ok(clean_ai_html(reasoning_text));
    }

    let finish_reason = first_choice
        .get("finish_reason")
        .and_then(|v| v.as_str())
        .unwrap_or("unknown");

    Err(AppError::AiError(format!(
        "Provider returned empty completion (finish_reason: {finish_reason}). Try increasing Max Tokens or switching model."
    )))
}

pub fn build_evidence_prompt(
    template_type: &str,
    language: &str,
    style: &str,
    start_date: &str,
    end_date: &str,
    commits: &[CommitRecord],
) -> (String, String) {
    let lang_label = if language == "id" {
        "Indonesian"
    } else {
        "English"
    };

    let system_prompt = if template_type == "standup_markdown" {
        format!(
            "You are an engineering daily report assistant. Write bullet descriptions in {lang_label} using a {style} tone. \
            Return ONLY raw semantic HTML with NO markdown code fences, NO extra headings (<h2>/<h3>), and NO intro or outro text. \
            Follow this exact 4-section template structure and keep the exact section titles and footer:\n\
            <p><strong>✅ What I did yesterday:</strong></p>\n\
            <ul><li>[List tasks or achievements from completed daily reports]</li></ul>\n\
            <p><strong>🎯 What I plan to do today:</strong></p>\n\
            <ul><li>[Add today's planned tasks]</li></ul>\n\
            <p><strong>☑️ Completed:</strong></p>\n\
            <ul><li>Summarize each verified Git commit here in {lang_label} (include repo name and short hash, e.g. [repo] description (hash)).</li></ul>\n\
            <p><strong>⚠️ Blockers or Issues:</strong></p>\n\
            <ul><li>[Any obstacles or problems encountered]</li></ul>\n\
            <hr>\n\
            <p><em>Please update this task with your daily report</em></p>\n\
            Strict rules: Never invent meetings, QA/testing, deployments, or tasks not present in the Git commit metadata. \
            Keep the placeholder items for yesterday, today's plan, and blockers unless commit evidence explicitly indicates a blocker."
        )
    } else {
        format!(
            "You are an engineering work report assistant. Write in {lang_label} using a {style} tone. \
            Output clean semantic HTML (using <h2>, <h3>, <p>, <ul>, <li>, <strong>, <em>, <hr>) suitable for a rich-text editor. \
            Strict evidence rules: \
            1. Base every statement strictly on the provided Git commit metadata. \
            2. Never invent meetings, discussions, QA/testing, deployments, or business outcomes not supported by the commits. \
            3. Group related commits coherently by project. \
            4. Distinguish confirmed accomplishments from any inferred context. \
            5. If commit evidence is empty or sparse, state clearly that additional information is needed."
        )
    };

    let mut evidence = format!(
        "Template: {template_type}\nPeriod: {start_date} to {end_date}\nTotal commits: {}\n\nCommits:\n",
        commits.len()
    );

    for c in commits {
        let subject = c.message.lines().next().unwrap_or("").trim();
        let category = classify_commit(c);
        let files_list: Vec<String> = c
            .files
            .iter()
            .take(15)
            .map(|f| format!("{} (+{}/-{})", f.file_path, f.insertions, f.deletions))
            .collect();

        evidence.push_str(&format!(
            "- Repo: {} | Hash: {} | Date: {} | Category: {} | Message: {} | Stats: +{}/-{} | Files: {}\n",
            c.repository_name,
            c.short_hash,
            c.author_date,
            category,
            subject,
            c.insertions,
            c.deletions,
            if files_list.is_empty() {
                "none".to_string()
            } else {
                files_list.join(", ")
            }
        ));
    }

    (system_prompt, evidence)
}

pub async fn generate_report_html(
    config: &AiProviderConfig,
    api_key: Option<&str>,
    template_type: &str,
    language: &str,
    style: &str,
    start_date: &str,
    end_date: &str,
    commits: &[CommitRecord],
) -> Result<String, AppError> {
    let endpoint = config.api_endpoint.trim_end_matches('/');
    if !endpoint.starts_with("http://") && !endpoint.starts_with("https://") {
        return Err(AppError::AiError(
            "API endpoint must start with http:// or https://".to_string(),
        ));
    }

    let url = if endpoint.ends_with("/chat/completions") {
        endpoint.to_string()
    } else {
        format!("{endpoint}/chat/completions")
    };

    let (system_prompt, user_prompt) = build_evidence_prompt(
        template_type,
        language,
        style,
        start_date,
        end_date,
        commits,
    );

    let payload = ChatCompletionRequest {
        model: config.model.clone(),
        temperature: config.temperature,
        max_tokens: config.max_tokens,
        messages: vec![
            ChatMessage {
                role: "system".to_string(),
                content: system_prompt,
            },
            ChatMessage {
                role: "user".to_string(),
                content: user_prompt,
            },
        ],
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| AppError::AiError(e.to_string()))?;

    let mut req = client.post(&url).json(&payload);
    if config.provider_type == "openrouter" || endpoint.contains("openrouter.ai") {
        req = req
            .header("HTTP-Referer", "https://devreport.local")
            .header("X-Title", "DevReport");
    }
    if let Some(key) = api_key.filter(|k| !k.trim().is_empty()) {
        req = req.bearer_auth(key.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| AppError::AiError(format!("Request failed: {e}")))?;

    let status = resp.status();
    let raw_body = resp
        .text()
        .await
        .map_err(|e| AppError::AiError(format!("Failed reading provider response: {e}")))?;

    if !status.is_success() {
        return Err(AppError::AiError(format!(
            "Provider returned {status}: {raw_body}"
        )));
    }

    extract_completion_text(&raw_body)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_evidence_prompt_without_diff_contents() {
        let commit = CommitRecord {
            id: "1".to_string(),
            repository_id: "r1".to_string(),
            repository_name: "devreport".to_string(),
            commit_hash: "abc123456".to_string(),
            short_hash: "abc1234".to_string(),
            message: "feat: add ai adapter".to_string(),
            author_name: "Dev".to_string(),
            author_email: "dev@example.com".to_string(),
            author_date: "2026-12-13T10:00:00+08:00".to_string(),
            committer_date: "2026-12-13T10:00:00+08:00".to_string(),
            branch_name: Some("main".to_string()),
            parent_hashes: vec![],
            is_merge: false,
            insertions: 15,
            deletions: 3,
            files: vec![],
        };

        let (sys, user) = build_evidence_prompt(
            "daily",
            "id",
            "formal",
            "2026-12-13",
            "2026-12-13",
            &[commit],
        );

        assert!(sys.contains("Indonesian"));
        assert!(sys.contains("Never invent meetings"));
        assert!(user.contains("feat: add ai adapter"));
        assert!(user.contains("Feature Development"));
    }

    #[test]
    fn extracts_openrouter_content_and_error_variants() {
        let standard = r#"{"choices":[{"message":{"role":"assistant","content":"<p>Done</p>"}}]}"#;
        assert_eq!(extract_completion_text(standard).unwrap(), "<p>Done</p>");

        let null_with_reasoning = r#"{"choices":[{"finish_reason":"length","message":{"role":"assistant","content":null,"reasoning":"<p>Fallback</p>"}}]}"#;
        assert_eq!(
            extract_completion_text(null_with_reasoning).unwrap(),
            "<p>Fallback</p>"
        );

        let array_parts = r#"{"choices":[{"message":{"role":"assistant","content":[{"type":"text","text":"<p>Part 1</p>"}]}}]}"#;
        assert_eq!(extract_completion_text(array_parts).unwrap(), "<p>Part 1</p>");

        let http200_error = r#"{"error":{"message":"Provider returned error","code":429}}"#;
        let err = extract_completion_text(http200_error).unwrap_err().to_string();
        assert!(err.contains("429"));
        assert!(err.contains("Provider returned error"));
    }
}
