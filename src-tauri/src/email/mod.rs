use lettre::message::{Attachment, MultiPart, SinglePart};
use lettre::transport::smtp::authentication::Credentials;
use lettre::{AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor};

use crate::error::AppError;
use crate::export::render_report_bytes;
use crate::models::{EmailAccount, ReportRecord, SendReportEmailRequest};

const EMAIL_KEYRING_SERVICE: &str = "com.devreport.email";

pub fn store_email_password(account_id: &str, password: &str) -> Result<(), AppError> {
    let entry = keyring::Entry::new(EMAIL_KEYRING_SERVICE, account_id)
        .map_err(|e| AppError::SecretError(e.to_string()))?;
    entry
        .set_password(password)
        .map_err(|e| AppError::SecretError(e.to_string()))
}

pub fn load_email_password(account_id: &str) -> Result<Option<String>, AppError> {
    let entry = keyring::Entry::new(EMAIL_KEYRING_SERVICE, account_id)
        .map_err(|e| AppError::SecretError(e.to_string()))?;
    match entry.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(AppError::SecretError(e.to_string())),
    }
}

pub fn delete_email_password(account_id: &str) -> Result<(), AppError> {
    let entry = keyring::Entry::new(EMAIL_KEYRING_SERVICE, account_id)
        .map_err(|e| AppError::SecretError(e.to_string()))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(AppError::SecretError(e.to_string())),
    }
}

pub fn has_stored_email_password(account_id: &str) -> bool {
    matches!(load_email_password(account_id), Ok(Some(p)) if !p.is_empty())
}

pub async fn send_report_via_smtp(
    account: &EmailAccount,
    password: &str,
    report: &ReportRecord,
    request: &SendReportEmailRequest,
) -> Result<(), AppError> {
    if !request.confirmed {
        return Err(AppError::EmailError(
            "Explicit confirmation is required before sending email".to_string(),
        ));
    }

    if request.to.is_empty() {
        return Err(AppError::EmailError(
            "At least one recipient (To) is required".to_string(),
        ));
    }

    let smtp_host = account
        .smtp_host
        .as_deref()
        .filter(|h| !h.trim().is_empty())
        .ok_or_else(|| AppError::EmailError("SMTP host is not configured".to_string()))?;
    let smtp_port = account.smtp_port.unwrap_or(587) as u16;

    let from_str = if account.display_name.trim().is_empty() {
        account.email_address.clone()
    } else {
        format!("{} <{}>", account.display_name.trim(), account.email_address)
    };

    let mut builder = Message::builder()
        .from(
            from_str
                .parse()
                .map_err(|e| AppError::EmailError(format!("Invalid sender address: {e}")))?,
        )
        .subject(request.subject.trim());

    for addr in &request.to {
        builder = builder.to(
            addr.trim()
                .parse()
                .map_err(|e| AppError::EmailError(format!("Invalid To address {addr}: {e}")))?,
        );
    }
    for addr in &request.cc {
        if !addr.trim().is_empty() {
            builder = builder.cc(addr
                .trim()
                .parse()
                .map_err(|e| AppError::EmailError(format!("Invalid CC address {addr}: {e}")))?);
        }
    }
    for addr in &request.bcc {
        if !addr.trim().is_empty() {
            builder = builder.bcc(addr
                .trim()
                .parse()
                .map_err(|e| AppError::EmailError(format!("Invalid BCC address {addr}: {e}")))?);
        }
    }

    let email = if request.attach_pdf {
        let pdf_bytes = render_report_bytes(report, "pdf")?;
        let filename = format!(
            "{}.pdf",
            report
                .title
                .chars()
                .map(|c| if c.is_alphanumeric() || c == '-' { c } else { '_' })
                .collect::<String>()
        );
        let attachment = Attachment::new(filename).body(
            pdf_bytes,
            "application/pdf"
                .parse()
                .map_err(|e| AppError::EmailError(format!("MIME error: {e}")))?,
        );

        builder
            .multipart(
                MultiPart::mixed()
                    .singlepart(SinglePart::html(request.html_body.clone()))
                    .singlepart(attachment),
            )
            .map_err(|e| AppError::EmailError(format!("Failed to build email: {e}")))?
    } else {
        builder
            .singlepart(SinglePart::html(request.html_body.clone()))
            .map_err(|e| AppError::EmailError(format!("Failed to build email: {e}")))?
    };

    let creds = Credentials::new(account.email_address.clone(), password.to_string());
    let mailer = AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(smtp_host)
        .map_err(|e| AppError::EmailError(format!("SMTP relay error: {e}")))?
        .port(smtp_port)
        .credentials(creds)
        .build();

    mailer
        .send(email)
        .await
        .map_err(|e| AppError::EmailError(format!("Failed to send email: {e}")))?;

    Ok(())
}
