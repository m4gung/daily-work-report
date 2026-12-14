use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Invalid path: {0}")]
    InvalidPath(String),

    #[error("Not a valid Git repository: {0}")]
    NotGitRepository(String),

    #[error("Repository already registered: {0}")]
    DuplicateRepository(String),

    #[error("Repository not found: {0}")]
    NotFound(String),

    #[error("Git executable error: {0}")]
    GitError(String),

    #[error("AI provider error: {0}")]
    AiError(String),

    #[error("Credential storage error: {0}")]
    SecretError(String),

    #[error("Export error: {0}")]
    ExportError(String),

    #[error("Email delivery error: {0}")]
    EmailError(String),

    #[error("Web automation error: {0}")]
    AutomationError(String),

    #[error("Database error: {0}")]
    DatabaseError(#[from] rusqlite::Error),

    #[error("IO error: {0}")]
    IoError(#[from] std::io::Error),
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ErrorPayload {
    message: String,
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        ErrorPayload {
            message: self.to_string(),
        }
        .serialize(serializer)
    }
}
