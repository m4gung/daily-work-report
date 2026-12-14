use std::path::{Path, PathBuf};

use crate::error::AppError;

pub fn canonicalize_existing_dir(raw_path: &str) -> Result<PathBuf, AppError> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err(AppError::InvalidPath("Path cannot be empty".to_string()));
    }

    let candidate = Path::new(trimmed);
    if !candidate.exists() {
        return Err(AppError::InvalidPath(format!(
            "Directory does not exist: {trimmed}"
        )));
    }

    let canonical = std::fs::canonicalize(candidate)?;
    if !canonical.is_dir() {
        return Err(AppError::InvalidPath(format!(
            "Path is not a directory: {trimmed}"
        )));
    }

    Ok(canonical)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn rejects_empty_and_missing_paths() {
        assert!(matches!(
            canonicalize_existing_dir("   "),
            Err(AppError::InvalidPath(_))
        ));
        assert!(matches!(
            canonicalize_existing_dir("/nonexistent/devreport/path"),
            Err(AppError::InvalidPath(_))
        ));
    }

    #[test]
    fn rejects_regular_files() {
        let dir = TempDir::new().unwrap();
        let file = dir.path().join("sample.txt");
        std::fs::write(&file, "hi").unwrap();

        assert!(matches!(
            canonicalize_existing_dir(file.to_str().unwrap()),
            Err(AppError::InvalidPath(_))
        ));
    }
}
