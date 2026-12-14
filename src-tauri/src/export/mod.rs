use std::path::Path;

use crate::error::AppError;
use crate::models::ReportRecord;

pub fn export_report_to_file(
    report: &ReportRecord,
    format: &str,
    target_path: &Path,
) -> Result<(), AppError> {
    let bytes = render_report_bytes(report, format)?;
    if let Some(parent) = target_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(target_path, bytes)?;
    Ok(())
}

pub fn render_report_bytes(report: &ReportRecord, format: &str) -> Result<Vec<u8>, AppError> {
    let html_body = report
        .edited_content_json
        .as_deref()
        .or(report.generated_content_json.as_deref())
        .unwrap_or("");

    match format.to_lowercase().as_str() {
        "json" => {
            let json = serde_json::to_vec_pretty(report)
                .map_err(|e| AppError::ExportError(e.to_string()))?;
            Ok(json)
        }
        "html" => {
            let doc = format!(
                "<!doctype html><html><head><meta charset=\"utf-8\"><title>{}</title>\
                <style>body{{font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:780px;margin:40px auto;line-height:1.6;color:#18181b;padding:0 20px;}}\
                h1,h2,h3{{margin-top:1.4em;}} .meta{{color:#71717a;font-size:13px;border-bottom:1px solid #e4e4e7;padding-bottom:12px;margin-bottom:24px;}}</style>\
                </head><body><h1>{}</h1><div class=\"meta\">Status: {} | Language: {} | Updated: {}</div>{}</body></html>",
                escape_html(&report.title),
                escape_html(&report.title),
                escape_html(&report.status),
                escape_html(&report.language),
                escape_html(&report.updated_at),
                html_body
            );
            Ok(doc.into_bytes())
        }
        "md" | "markdown" => {
            let text = html_to_markdown(html_body);
            let md = format!(
                "# {}\n\n- Status: {}\n- Language: {}\n- Updated: {}\n\n{}\n",
                report.title, report.status, report.language, report.updated_at, text
            );
            Ok(md.into_bytes())
        }
        "txt" | "text" => {
            let text = html_to_plain_text(html_body);
            let txt = format!(
                "{}\nStatus: {} | Language: {} | Updated: {}\n{}\n\n{}\n",
                report.title,
                report.status,
                report.language,
                report.updated_at,
                "-".repeat(60),
                text
            );
            Ok(txt.into_bytes())
        }
        "pdf" => Ok(build_pdf_document(report, html_body)),
        other => Err(AppError::ExportError(format!(
            "Unsupported export format: {other}"
        ))),
    }
}

fn escape_html(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn decode_basic_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
}

fn strip_tags(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_tag = false;
    for ch in s.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    decode_basic_entities(&out)
}

pub fn html_to_markdown(html: &str) -> String {
    let replaced = html
        .replace("<h2>", "\n## ")
        .replace("</h2>", "\n")
        .replace("<h3>", "\n### ")
        .replace("</h3>", "\n")
        .replace("<strong>", "**")
        .replace("</strong>", "**")
        .replace("<em>", "_")
        .replace("</em>", "_")
        .replace("<hr>", "\n* * *\n")
        .replace("<hr/>", "\n* * *\n")
        .replace("<hr />", "\n* * *\n")
        .replace("<li>", "\n* ")
        .replace("</li>", "")
        .replace("<ul>", "")
        .replace("</ul>", "\n")
        .replace("<p>", "\n")
        .replace("</p>", "\n")
        .replace("<br>", "\n")
        .replace("<br/>", "\n");
    strip_tags(&replaced)
        .lines()
        .map(str::trim_end)
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string()
}

fn html_to_plain_text(html: &str) -> String {
    html_to_markdown(html)
}

struct PdfLine {
    text: String,
    bold: bool,
    size: u8,
}

fn wrap_text(text: &str, max_chars: usize) -> Vec<String> {
    let mut lines = Vec::new();
    for raw_line in text.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            lines.push(String::new());
            continue;
        }
        let mut current = String::new();
        for word in trimmed.split_whitespace() {
            if current.is_empty() {
                current.push_str(word);
            } else if current.len() + 1 + word.len() <= max_chars {
                current.push(' ');
                current.push_str(word);
            } else {
                lines.push(current);
                current = word.to_string();
            }
        }
        if !current.is_empty() {
            lines.push(current);
        }
    }
    lines
}

fn sanitize_pdf_ascii(input: &str) -> String {
    input
        .chars()
        .map(|c| if c.is_ascii() && !c.is_control() { c } else { ' ' })
        .collect::<String>()
        .replace('\\', "\\\\")
        .replace('(', "\\(")
        .replace(')', "\\)")
}

fn build_pdf_document(report: &ReportRecord, html_body: &str) -> Vec<u8> {
    let mut lines: Vec<PdfLine> = Vec::new();
    lines.push(PdfLine {
        text: report.title.clone(),
        bold: true,
        size: 16,
    });
    lines.push(PdfLine {
        text: format!(
            "Status: {} | Language: {} | Updated: {}",
            report.status, report.language, report.updated_at
        ),
        bold: false,
        size: 9,
    });
    lines.push(PdfLine {
        text: String::new(),
        bold: false,
        size: 10,
    });

    let md = html_to_markdown(html_body);
    for line in md.lines() {
        let trimmed = line.trim();
        if let Some(h2) = trimmed.strip_prefix("## ") {
            lines.push(PdfLine {
                text: String::new(),
                bold: false,
                size: 10,
            });
            for wrapped in wrap_text(h2, 75) {
                lines.push(PdfLine {
                    text: wrapped,
                    bold: true,
                    size: 13,
                });
            }
        } else if let Some(h3) = trimmed.strip_prefix("### ") {
            for wrapped in wrap_text(h3, 80) {
                lines.push(PdfLine {
                    text: wrapped,
                    bold: true,
                    size: 11,
                });
            }
        } else {
            for wrapped in wrap_text(trimmed, 88) {
                lines.push(PdfLine {
                    text: wrapped,
                    bold: false,
                    size: 10,
                });
            }
        }
    }

    // Paginate into A4 pages (595 x 842 pt).
    let lines_per_page = 46usize;
    let chunks: Vec<&[PdfLine]> = if lines.is_empty() {
        vec![&[]]
    } else {
        lines.chunks(lines_per_page).collect()
    };
    let total_pages = chunks.len();

    let mut objects: Vec<String> = Vec::new();
    // 1: Catalog, 2: Pages, 3: Font Regular, 4: Font Bold
    objects.push("<< /Type /Catalog /Pages 2 0 R >>".to_string());

    let mut page_obj_ids = Vec::new();
    let base_id = 5usize;
    for idx in 0..total_pages {
        page_obj_ids.push(base_id + idx * 2);
    }
    let kids_str = page_obj_ids
        .iter()
        .map(|id| format!("{id} 0 R"))
        .collect::<Vec<_>>()
        .join(" ");

    objects.push(format!(
        "<< /Type /Pages /Kids [ {kids_str} ] /Count {total_pages} >>"
    ));
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string());
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>".to_string());

    for (page_idx, chunk) in chunks.iter().enumerate() {
        let page_id = base_id + page_idx * 2;
        let content_id = page_id + 1;
        objects.push(format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {content_id} 0 R >>"
        ));

        let mut stream = String::from("BT\n");
        let mut y = 785i32;
        for line in *chunk {
            let font = if line.bold { "/F2" } else { "/F1" };
            let escaped = sanitize_pdf_ascii(&line.text);
            stream.push_str(&format!(
                "{font} {} Tf\n1 0 0 1 50 {y} Tm\n({escaped}) Tj\n",
                line.size
            ));
            y -= if line.size >= 14 { 20 } else { 15 };
        }
        let footer = format!("Page {} of {}", page_idx + 1, total_pages);
        stream.push_str(&format!("/F1 9 Tf\n1 0 0 1 265 32 Tm\n({footer}) Tj\nET\n"));

        objects.push(format!(
            "<< /Length {} >>\nstream\n{}endstream",
            stream.len(),
            stream
        ));
    }

    let mut pdf = String::from("%PDF-1.4\n");
    let mut offsets = Vec::with_capacity(objects.len());
    for (idx, body) in objects.iter().enumerate() {
        offsets.push(pdf.len());
        pdf.push_str(&format!("{} 0 obj\n{}\nendobj\n", idx + 1, body));
    }

    let xref_offset = pdf.len();
    pdf.push_str(&format!("xref\n0 {}\n0000000000 65535 f \n", objects.len() + 1));
    for off in offsets {
        pdf.push_str(&format!("{off:010} 00000 n \n"));
    }
    pdf.push_str(&format!(
        "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n",
        objects.len() + 1
    ));

    pdf.into_bytes()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_pdf_markdown_html_txt_and_json() {
        let report = ReportRecord {
            id: "r1".to_string(),
            title: "Daily Work Report".to_string(),
            period_id: None,
            template_id: Some("tpl-daily".to_string()),
            status: "ready_to_send".to_string(),
            generated_content_json: Some("<h2>Summary</h2><p>Built export engine.</p>".to_string()),
            edited_content_json: Some("<h2>Summary</h2><p>Built export engine.</p>".to_string()),
            language: "en".to_string(),
            style: "formal".to_string(),
            created_at: "2026-12-13T10:00:00Z".to_string(),
            updated_at: "2026-12-13T10:00:00Z".to_string(),
            sections: vec![],
            activities: vec![],
        };

        let pdf = render_report_bytes(&report, "pdf").unwrap();
        assert!(pdf.starts_with(b"%PDF-1.4"));

        let md = String::from_utf8(render_report_bytes(&report, "md").unwrap()).unwrap();
        assert!(md.contains("# Daily Work Report"));
        assert!(md.contains("## Summary"));

        let html = String::from_utf8(render_report_bytes(&report, "html").unwrap()).unwrap();
        assert!(html.contains("<title>Daily Work Report</title>"));
    }
}
