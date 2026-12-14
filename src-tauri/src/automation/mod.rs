use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::models::{ReportRecord, WebAutomationProfile};

const WEB_KEYRING_SERVICE: &str = "com.devreport.web";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebLoginCredentials {
    pub username: String,
    pub password: String,
}

pub fn store_web_credentials(
    profile_id: &str,
    username: &str,
    password: &str,
) -> Result<(), AppError> {
    let payload = serde_json::to_string(&WebLoginCredentials {
        username: username.to_string(),
        password: password.to_string(),
    })
    .map_err(|e| AppError::SecretError(e.to_string()))?;
    let entry = keyring::Entry::new(WEB_KEYRING_SERVICE, profile_id)
        .map_err(|e| AppError::SecretError(e.to_string()))?;
    entry
        .set_password(&payload)
        .map_err(|e| AppError::SecretError(e.to_string()))
}

pub fn load_web_credentials(profile_id: &str) -> Result<Option<WebLoginCredentials>, AppError> {
    let entry = keyring::Entry::new(WEB_KEYRING_SERVICE, profile_id)
        .map_err(|e| AppError::SecretError(e.to_string()))?;
    match entry.get_password() {
        Ok(raw) => {
            let parsed = serde_json::from_str::<WebLoginCredentials>(&raw).ok();
            Ok(parsed)
        }
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(AppError::SecretError(e.to_string())),
    }
}

pub fn delete_web_credentials(profile_id: &str) -> Result<(), AppError> {
    let entry = keyring::Entry::new(WEB_KEYRING_SERVICE, profile_id)
        .map_err(|e| AppError::SecretError(e.to_string()))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(AppError::SecretError(e.to_string())),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SidecarStep {
    target_selector: String,
    action_type: String,
    value: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SidecarJob {
    command: String,
    target_url: String,
    user_data_dir: String,
    submit_mode: String,
    submit_selector: Option<String>,
    login_check_selector: Option<String>,
    login_credentials: Option<WebLoginCredentials>,
    confirmed: bool,
    steps: Vec<SidecarStep>,
}

pub fn validate_http_url(url: &str) -> Result<String, AppError> {
    let trimmed = url.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err(AppError::AutomationError(
            "Target URL must start with http:// or https://".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

fn resolve_sidecar_script(resource_dir: Option<&Path>) -> Result<PathBuf, AppError> {
    let mut candidates = Vec::new();
    if let Some(res) = resource_dir {
        candidates.push(res.join("automation-sidecar/index.mjs"));
        candidates.push(res.join("_up_/automation-sidecar/index.mjs"));
    }
    candidates.push(PathBuf::from("automation-sidecar/index.mjs"));
    candidates.push(PathBuf::from("../automation-sidecar/index.mjs"));

    for candidate in candidates {
        if candidate.exists() {
            return std::fs::canonicalize(candidate).map_err(AppError::IoError);
        }
    }
    Err(AppError::AutomationError(
        "Playwright sidecar script (automation-sidecar/index.mjs) was not found".to_string(),
    ))
}

fn find_node_binary() -> PathBuf {
    let candidates = [
        "/opt/homebrew/bin/node",
        "/usr/local/bin/node",
        "/usr/bin/node",
    ];
    for c in candidates {
        let p = Path::new(c);
        if p.exists() {
            return p.to_path_buf();
        }
    }
    PathBuf::from("node")
}

fn strip_html_for_text(html: &str) -> String {
    let with_newlines = html
        .replace("</p>", "\n")
        .replace("</li>", "\n")
        .replace("</h2>", "\n")
        .replace("</h3>", "\n")
        .replace("<br>", "\n")
        .replace("<br/>", "\n");
    let mut out = String::with_capacity(with_newlines.len());
    let mut in_tag = false;
    for ch in with_newlines.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .trim()
        .to_string()
}

pub fn resolve_mapped_value(
    source_field: &str,
    static_value: Option<&str>,
    report: &ReportRecord,
) -> String {
    let html = report
        .edited_content_json
        .as_deref()
        .or(report.generated_content_json.as_deref())
        .unwrap_or("");
    let plain = strip_html_for_text(html);

    match source_field {
        "report.title" => report.title.clone(),
        "report.date" => report.created_at.chars().take(10).collect(),
        "report.full_html" => html.to_string(),
        "report.full_markdown" => crate::export::html_to_markdown(html),
        "report.full_text" => plain,
        "report.activities_text" => report
            .activities
            .iter()
            .filter(|a| a.is_included)
            .map(|a| format!("- [{}] {}", a.category, a.description))
            .collect::<Vec<_>>()
            .join("\n"),
        "custom" => static_value.unwrap_or("").to_string(),
        _ => static_value.unwrap_or("").to_string(),
    }
}

pub fn run_picker_session(
    app_data_dir: &Path,
    resource_dir: Option<&Path>,
    profile: &WebAutomationProfile,
) -> Result<Vec<String>, AppError> {
    let url = validate_http_url(&profile.target_url)?;
    let script = resolve_sidecar_script(resource_dir)?;
    let user_data_dir = app_data_dir
        .join("browser-profiles")
        .join(sanitize_key(&profile.browser_profile_key));

    let login_credentials = load_web_credentials(&profile.id).ok().flatten();

    let job = SidecarJob {
        command: "open_and_pick".to_string(),
        target_url: url,
        user_data_dir: user_data_dir.display().to_string(),
        submit_mode: profile.submit_mode.clone(),
        submit_selector: profile.submit_selector.clone(),
        login_check_selector: profile.login_check_selector.clone(),
        login_credentials,
        confirmed: false,
        steps: Vec::new(),
    };

    let stdout = invoke_sidecar(&script, &job)?;
    let mut picked = Vec::new();
    for line in stdout.lines() {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(line) {
            if val.get("type").and_then(|v| v.as_str()) == Some("picked") {
                if let Some(sel) = val.get("selector").and_then(|v| v.as_str()) {
                    picked.push(sel.to_string());
                }
            } else if val.get("type").and_then(|v| v.as_str()) == Some("error") {
                let msg = val
                    .get("message")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Unknown sidecar error");
                return Err(AppError::AutomationError(msg.to_string()));
            }
        }
    }
    Ok(picked)
}

pub fn execute_automation_run(
    app_data_dir: &Path,
    resource_dir: Option<&Path>,
    profile: &WebAutomationProfile,
    report: &ReportRecord,
    confirmed: bool,
) -> Result<String, AppError> {
    if profile.submit_mode == "auto_submit" && !confirmed {
        return Err(AppError::AutomationError(
            "Explicit confirmation is required for auto_submit mode".to_string(),
        ));
    }

    let url = validate_http_url(&profile.target_url)?;
    let script = resolve_sidecar_script(resource_dir)?;
    let user_data_dir = app_data_dir
        .join("browser-profiles")
        .join(sanitize_key(&profile.browser_profile_key));

    let steps: Vec<SidecarStep> = profile
        .mappings
        .iter()
        .map(|m| SidecarStep {
            target_selector: m.target_selector.clone(),
            action_type: m.action_type.clone(),
            value: resolve_mapped_value(&m.source_field, m.static_value.as_deref(), report),
        })
        .collect();

    let login_credentials = load_web_credentials(&profile.id).ok().flatten();

    let job = SidecarJob {
        command: "run_automation".to_string(),
        target_url: url,
        user_data_dir: user_data_dir.display().to_string(),
        submit_mode: profile.submit_mode.clone(),
        submit_selector: profile.submit_selector.clone(),
        login_check_selector: profile.login_check_selector.clone(),
        login_credentials,
        confirmed,
        steps,
    };

    let stdout = invoke_sidecar(&script, &job)?;
    for line in stdout.lines() {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(line) {
            match val.get("type").and_then(|v| v.as_str()) {
                Some("completed") => {
                    return Ok(val
                        .get("status")
                        .and_then(|v| v.as_str())
                        .unwrap_or("awaiting_manual_submit")
                        .to_string());
                }
                Some("error") => {
                    let msg = val
                        .get("message")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Automation failed");
                    return Err(AppError::AutomationError(msg.to_string()));
                }
                _ => {}
            }
        }
    }

    Ok("awaiting_manual_submit".to_string())
}

fn invoke_sidecar(script_path: &Path, job: &SidecarJob) -> Result<String, AppError> {
    let payload =
        serde_json::to_string(job).map_err(|e| AppError::AutomationError(e.to_string()))?;

    let node_bin = find_node_binary();
    let mut child = Command::new(node_bin)
        .arg(script_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| AppError::AutomationError(format!("Failed to start Node.js sidecar: {e}")))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(payload.as_bytes())
            .map_err(|e| AppError::AutomationError(e.to_string()))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| AppError::AutomationError(e.to_string()))?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(AppError::AutomationError(if stderr.is_empty() {
            stdout
        } else {
            stderr
        }));
    }

    Ok(stdout)
}

fn sanitize_key(key: &str) -> String {
    let cleaned: String = key
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    if cleaned.is_empty() {
        "default".to_string()
    } else {
        cleaned
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::ReportActivity;

    #[test]
    fn validates_urls_and_resolves_report_fields() {
        assert!(validate_http_url("https://portal.example.com/daily").is_ok());
        assert!(validate_http_url("file:///etc/passwd").is_err());

        let report = ReportRecord {
            id: "r1".to_string(),
            title: "Daily Report Dec 13".to_string(),
            period_id: None,
            template_id: None,
            status: "ready_to_send".to_string(),
            generated_content_json: Some("<p>Built web automation.</p>".to_string()),
            edited_content_json: Some("<p>Built web automation.</p>".to_string()),
            language: "en".to_string(),
            style: "formal".to_string(),
            created_at: "2026-12-13T10:00:00Z".to_string(),
            updated_at: "2026-12-13T10:00:00Z".to_string(),
            sections: vec![],
            activities: vec![ReportActivity {
                id: "a1".to_string(),
                report_id: "r1".to_string(),
                section_id: None,
                repository_id: None,
                repository_name: None,
                source_type: "git".to_string(),
                source_ref_id: None,
                category: "Feature Development".to_string(),
                description: "Add Playwright sidecar".to_string(),
                is_included: true,
                sort_order: 0,
            }],
        };

        assert_eq!(
            resolve_mapped_value("report.title", None, &report),
            "Daily Report Dec 13"
        );
        assert_eq!(
            resolve_mapped_value("report.date", None, &report),
            "2026-12-13"
        );
        assert_eq!(
            resolve_mapped_value("report.full_text", None, &report),
            "Built web automation."
        );
        assert!(resolve_mapped_value("report.activities_text", None, &report)
            .contains("Add Playwright sidecar"));
    }
}
