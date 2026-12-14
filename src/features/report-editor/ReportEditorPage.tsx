import { useEffect, useState } from "react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Check,
  Copy,
  Download,
  Eye,
  FilePlus2,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Mail,
  Plus,
  Redo2,
  Save,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type {
  AiProviderConfig,
  EmailAccount,
  EmailDeliveryLog,
  GenerateAiReportRequest,
  GenerateReportRequest,
  ReportActivity,
  ReportRecord,
  ReportTemplate,
  Repository,
  SaveReportRequest,
  SendReportEmailRequest,
} from "@/types/repository";

interface ReportEditorPageProps {
  templates: ReportTemplate[];
  repositories: Repository[];
  aiProviders: AiProviderConfig[];
  emailAccounts: EmailAccount[];
  activeReport: ReportRecord | null;
  timezone: string;
  defaultLanguage: "id" | "en";
  defaultDateMode: "author" | "committer";
  isGenerating: boolean;
  isSaving: boolean;
  onGenerate: (request: GenerateReportRequest) => Promise<ReportRecord>;
  onGenerateAi: (request: GenerateAiReportRequest) => Promise<ReportRecord>;
  onSave: (request: SaveReportRequest) => Promise<ReportRecord>;
  onExport: (reportId: string, format: string, targetPath: string) => Promise<string>;
  onSendEmail: (request: SendReportEmailRequest) => Promise<EmailDeliveryLog>;
}

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function ReportEditorPage({
  templates,
  repositories,
  aiProviders,
  emailAccounts,
  activeReport,
  timezone,
  defaultLanguage,
  defaultDateMode,
  isGenerating,
  isSaving,
  onGenerate,
  onGenerateAi,
  onSave,
  onExport,
  onSendEmail,
}: ReportEditorPageProps) {
  const [templateId, setTemplateId] = useState<string>("tpl-standup-markdown");
  const [language, setLanguage] = useState<string>(defaultLanguage);
  const [style, setStyle] = useState<string>("formal");
  const [selectedProviderId, setSelectedProviderId] = useState<string>("");
  const [startDate, setStartDate] = useState<string>(todayIsoDate);
  const [endDate, setEndDate] = useState<string>(todayIsoDate);
  const [selectedRepoId, setSelectedRepoId] = useState<string>("all");

  const [title, setTitle] = useState<string>("");
  const [status, setStatus] = useState<string>("draft");
  const [activities, setActivities] = useState<ReportActivity[]>([]);
  const [newActivityText, setNewActivityText] = useState<string>("");
  const [newActivityCategory, setNewActivityCategory] = useState<string>("Feature Development");
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [previewMode, setPreviewMode] = useState<boolean>(false);
  const [confirmOverwriteMode, setConfirmOverwriteMode] = useState<"deterministic" | "ai" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [exportFormat, setExportFormat] = useState<string>("pdf");
  const [emailModalOpen, setEmailModalOpen] = useState<boolean>(false);
  const [emailAccountId, setEmailAccountId] = useState<string>("");
  const [emailTo, setEmailTo] = useState<string>("");
  const [emailCc, setEmailCc] = useState<string>("");
  const [emailBcc, setEmailBcc] = useState<string>("");
  const [emailSubject, setEmailSubject] = useState<string>("");
  const [attachPdf, setAttachPdf] = useState<boolean>(true);
  const [confirmSend, setConfirmSend] = useState<boolean>(false);
  const [isSendingEmail, setIsSendingEmail] = useState<boolean>(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState<boolean>(false);

  useEffect(() => {
    if (!emailAccountId && emailAccounts.length > 0) {
      const def = emailAccounts.find((a) => a.isDefault) ?? emailAccounts[0];
      setEmailAccountId(def.id);
    }
  }, [emailAccounts, emailAccountId]);

  useEffect(() => {
    if (!selectedProviderId && aiProviders.length > 0) {
      const def = aiProviders.find((p) => p.isDefault) ?? aiProviders[0];
      setSelectedProviderId(def.id);
    }
  }, [aiProviders, selectedProviderId]);

  const editor = useEditor({
    extensions: [StarterKit],
    content: activeReport?.editedContentJson ?? "<p>Generate a report or select one from Report Archive.</p>",
    onUpdate: () => {
      setIsDirty(true);
    },
  });

  useEffect(() => {
    if (!activeReport) return;
    setTitle(activeReport.title);
    setStatus(activeReport.status);
    setActivities(activeReport.activities);
    setIsDirty(false);
    if (editor) {
      const html = activeReport.editedContentJson ?? activeReport.generatedContentJson ?? "";
      if (editor.getHTML() !== html) {
        editor.commands.setContent(html, { emitUpdate: false });
      }
    }
  }, [activeReport, editor]);

  const executeGenerate = async (mode: "deterministic" | "ai") => {
    setConfirmOverwriteMode(null);
    setFeedback(null);
    setErrorMsg(null);
    try {
      if (mode === "ai") {
        if (!selectedProviderId) {
          setErrorMsg("Configure an AI provider in Settings first.");
          return;
        }
        const created = await onGenerateAi({
          providerId: selectedProviderId,
          templateId,
          language,
          style,
          startDate,
          endDate,
          timezone,
          dateMode: defaultDateMode,
          repositoryIds: selectedRepoId === "all" ? undefined : [selectedRepoId],
          includeMerges: true,
        });
        setFeedback(`AI generated report "${created.title}".`);
      } else {
        const created = await onGenerate({
          templateId,
          language,
          style,
          startDate,
          endDate,
          timezone,
          dateMode: defaultDateMode,
          repositoryIds: selectedRepoId === "all" ? undefined : [selectedRepoId],
          includeMerges: true,
        });
        setFeedback(`Generated report "${created.title}".`);
      }
    } catch (err) {
      const msg =
        typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : String(err);
      setErrorMsg(msg);
    }
  };

  const handleGenerateClick = async (mode: "deterministic" | "ai") => {
    if (isDirty) {
      setConfirmOverwriteMode(mode);
      return;
    }
    await executeGenerate(mode);
  };

  const handleSave = async (nextStatus?: string) => {
    if (!activeReport || !editor) return;
    setFeedback(null);
    const targetStatus = nextStatus ?? (isDirty ? "edited" : status);
    const saved = await onSave({
      id: activeReport.id,
      title: title.trim() || activeReport.title,
      status: targetStatus,
      editedContentJson: editor.getHTML(),
      sections: activeReport.sections,
      activities,
    });
    setStatus(saved.status);
    setIsDirty(false);
    setFeedback("Report saved locally.");
  };

  const handleExport = async () => {
    if (!activeReport) return;
    setErrorMsg(null);
    setFeedback(null);
    const safeName = (title || activeReport.title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const targetPath = await saveDialog({
      defaultPath: `${safeName || "report"}.${exportFormat}`,
      filters: [{ name: exportFormat.toUpperCase(), extensions: [exportFormat] }],
    });
    if (!targetPath) return;

    try {
      const savedPath = await onExport(activeReport.id, exportFormat, targetPath);
      setFeedback(`Exported ${exportFormat.toUpperCase()} to ${savedPath}`);
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleCopyMarkdown = () => {
    if (!editor) return;
    const md = htmlToMarkdownClient(editor.getHTML());
    navigator.clipboard?.writeText(md);
    setCopiedMarkdown(true);
    setTimeout(() => setCopiedMarkdown(false), 1800);
  };

  const handleOpenEmailModal = () => {
    if (!activeReport) return;
    setEmailSubject(title || activeReport.title);
    setConfirmSend(false);
    setEmailModalOpen(true);
  };

  const handleSendEmail = async () => {
    if (!activeReport || !editor || !confirmSend) return;
    setIsSendingEmail(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const splitEmails = (raw: string) =>
        raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

      await onSendEmail({
        reportId: activeReport.id,
        accountId: emailAccountId,
        to: splitEmails(emailTo),
        cc: splitEmails(emailCc),
        bcc: splitEmails(emailBcc),
        subject: emailSubject,
        htmlBody: editor.getHTML(),
        attachPdf,
        confirmed: true,
      });
      setEmailModalOpen(false);
      setStatus("sent");
      setFeedback("Email sent and logged.");
    } catch (err) {
      const msg =
        typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : String(err);
      setErrorMsg(msg);
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleAddManualActivity = () => {
    if (!activeReport || !newActivityText.trim()) return;
    const item: ReportActivity = {
      id: crypto.randomUUID(),
      reportId: activeReport.id,
      sectionId: null,
      repositoryId: null,
      repositoryName: "Manual",
      sourceType: "manual",
      sourceRefId: null,
      category: newActivityCategory,
      description: newActivityText.trim(),
      isIncluded: true,
      sortOrder: activities.length,
    };
    setActivities((prev) => [...prev, item]);
    setNewActivityText("");
    setIsDirty(true);
    if (editor) {
      editor
        .chain()
        .focus()
        .insertContent(`<p><strong>[${newActivityCategory}]</strong> ${item.description}</p>`)
        .run();
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Report Generator & Editor</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Generate structured daily reports from indexed Git commits and edit before export.
          </p>
        </div>

        {activeReport && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center">
              <select
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value)}
                aria-label="Export format"
                className="h-11 rounded-l-md border border-r-0 bg-card px-2.5 text-xs font-medium uppercase"
              >
                <option value="pdf">PDF</option>
                <option value="md">MD</option>
                <option value="html">HTML</option>
                <option value="txt">TXT</option>
                <option value="json">JSON</option>
              </select>
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-r-md border bg-card px-3 text-sm font-medium hover:bg-accent"
              >
                <Download className="h-4 w-4" />
                Export
              </button>
            </div>
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border bg-card px-3.5 text-sm font-medium hover:bg-accent"
            >
              {copiedMarkdown ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" />
                  Copied MD
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copy MD
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleOpenEmailModal}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border bg-card px-3.5 text-sm font-medium hover:bg-accent"
            >
              <Mail className="h-4 w-4" />
              Email
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode((p) => !p)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border bg-card px-3.5 text-sm font-medium hover:bg-accent"
            >
              <Eye className="h-4 w-4" />
              {previewMode ? "Edit Mode" : "Preview"}
            </button>
            <button
              type="button"
              onClick={() => handleSave("ready_to_send")}
              disabled={isSaving}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border bg-card px-3.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
            >
              Mark Ready
            </button>
            <button
              type="button"
              onClick={() => handleSave()}
              disabled={isSaving}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {isSaving ? "Saving..." : "Save Report"}
            </button>
          </div>
        )}
      </div>

      {/* Generator Controls */}
      <section className="rounded-md border bg-card p-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="block text-xs text-muted-foreground mb-1">Template</label>
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-muted-foreground mb-1">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            >
              <option value="id">Indonesian</option>
              <option value="en">English</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-muted-foreground mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-muted-foreground mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-muted-foreground mb-1">Repository</label>
            <select
              value={selectedRepoId}
              onChange={(e) => setSelectedRepoId(e.target.value)}
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            >
              <option value="all">All Enabled</option>
              {repositories.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-muted-foreground mb-1">Style</label>
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            >
              <option value="formal">Formal</option>
              <option value="concise">Concise</option>
              <option value="technical">Technical</option>
              <option value="management">Management</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleGenerateClick("deterministic")}
              disabled={isGenerating}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-foreground px-4 text-sm font-medium text-background hover:opacity-90 disabled:opacity-50"
            >
              <FilePlus2 className="h-4 w-4" />
              {isGenerating ? "Generating..." : "Generate (Local)"}
            </button>

            {aiProviders.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedProviderId}
                  onChange={(e) => setSelectedProviderId(e.target.value)}
                  aria-label="AI Provider"
                  className="h-11 rounded-md border bg-background px-2.5 text-sm"
                >
                  {aiProviders.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.model})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleGenerateClick("ai")}
                  disabled={isGenerating}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  Generate with AI
                </button>
              </div>
            )}
          </div>

          {confirmOverwriteMode && (
            <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs">
              <span>You have unsaved edits. Generate a new report anyway?</span>
              <button
                type="button"
                onClick={() => executeGenerate(confirmOverwriteMode)}
                className="rounded bg-destructive px-2.5 py-1 font-medium text-destructive-foreground"
              >
                Continue
              </button>
              <button
                type="button"
                onClick={() => setConfirmOverwriteMode(null)}
                className="rounded border px-2.5 py-1"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {aiProviders.length > 0 && (
          <p className="text-[11px] text-muted-foreground">
            Privacy: AI generation sends commit messages, timestamps, changed filenames, and line stats only. Source code and Git diffs are excluded.
          </p>
        )}
      </section>

      {errorMsg && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorMsg}
        </div>
      )}

      {feedback && (
        <div className="rounded-md border bg-card px-4 py-3 text-sm">{feedback}</div>
      )}

      {!activeReport ? (
        <div className="rounded-md border bg-card p-10 text-center text-sm text-muted-foreground">
          Select a date range and click Generate Report, or open an existing report from Report Archive.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Rich Text Editor */}
          <section className="lg:col-span-8 rounded-md border bg-card flex flex-col">
            <div className="border-b p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setIsDirty(true);
                  }}
                  aria-label="Report title"
                  className="flex-1 min-w-[200px] bg-transparent text-lg font-semibold outline-none focus:underline"
                />
                <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium uppercase">
                  {status.replace("_", " ")}
                </span>
              </div>

              {!previewMode && editor && (
                <div className="flex flex-wrap items-center gap-1 border-t pt-3">
                  <ToolbarButton
                    label="Bold"
                    active={editor.isActive("bold")}
                    onClick={() => editor.chain().focus().toggleBold().run()}
                  >
                    <Bold className="h-4 w-4" />
                  </ToolbarButton>
                  <ToolbarButton
                    label="Italic"
                    active={editor.isActive("italic")}
                    onClick={() => editor.chain().focus().toggleItalic().run()}
                  >
                    <Italic className="h-4 w-4" />
                  </ToolbarButton>
                  <ToolbarButton
                    label="Heading"
                    active={editor.isActive("heading", { level: 2 })}
                    onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                  >
                    <Heading2 className="h-4 w-4" />
                  </ToolbarButton>
                  <ToolbarButton
                    label="Bullet list"
                    active={editor.isActive("bulletList")}
                    onClick={() => editor.chain().focus().toggleBulletList().run()}
                  >
                    <List className="h-4 w-4" />
                  </ToolbarButton>
                  <ToolbarButton
                    label="Ordered list"
                    active={editor.isActive("orderedList")}
                    onClick={() => editor.chain().focus().toggleOrderedList().run()}
                  >
                    <ListOrdered className="h-4 w-4" />
                  </ToolbarButton>
                  <div className="mx-1 h-5 w-px bg-border" />
                  <ToolbarButton
                    label="Undo"
                    onClick={() => editor.chain().focus().undo().run()}
                  >
                    <Undo2 className="h-4 w-4" />
                  </ToolbarButton>
                  <ToolbarButton
                    label="Redo"
                    onClick={() => editor.chain().focus().redo().run()}
                  >
                    <Redo2 className="h-4 w-4" />
                  </ToolbarButton>
                </div>
              )}
            </div>

            <div className="p-5 prose prose-sm dark:prose-invert max-w-none min-h-[380px]">
              {previewMode ? (
                <div dangerouslySetInnerHTML={{ __html: editor?.getHTML() ?? "" }} />
              ) : (
                <EditorContent editor={editor} className="outline-none min-h-[340px]" />
              )}
            </div>
          </section>

          {/* Structured Activity Ledger */}
          <aside className="lg:col-span-4 rounded-md border bg-card p-4 space-y-4 h-fit">
            <div>
              <h2 className="text-sm font-semibold">Included Activities ({activities.length})</h2>
              <p className="text-xs text-muted-foreground">
                Add manual notes or remove entries from the report ledger.
              </p>
            </div>

            <div className="space-y-2">
              <select
                value={newActivityCategory}
                onChange={(e) => setNewActivityCategory(e.target.value)}
                className="h-9 w-full rounded-md border bg-background px-2.5 text-xs"
              >
                <option value="Feature Development">Feature Development</option>
                <option value="Bug Fixing">Bug Fixing</option>
                <option value="Refactoring">Refactoring</option>
                <option value="Testing">Testing</option>
                <option value="Documentation">Documentation</option>
                <option value="Research / Investigation">Research / Investigation</option>
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newActivityText}
                  onChange={(e) => setNewActivityText(e.target.value)}
                  placeholder="Add manual activity..."
                  className="h-9 flex-1 rounded-md border bg-background px-2.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddManualActivity}
                  aria-label="Add activity"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="divide-y border-t max-h-[360px] overflow-y-auto">
              {activities.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No activities recorded in this report.
                </div>
              ) : (
                activities.map((act) => (
                  <div key={act.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-primary">{act.category}</div>
                      <div className="text-foreground break-words">{act.description}</div>
                      {act.repositoryName && (
                        <div className="text-muted-foreground">{act.repositoryName}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActivities((prev) => prev.filter((item) => item.id !== act.id));
                        setIsDirty(true);
                      }}
                      aria-label="Remove activity"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Email Preview & Confirmation Modal */}
      {emailModalOpen && activeReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-md border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-base font-semibold">Send Report via Email</h2>
              <button
                type="button"
                aria-label="Close email dialog"
                onClick={() => setEmailModalOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-accent"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {emailAccounts.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                No SMTP email account configured. Add one in Settings first.
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">
                    Sender Account
                  </label>
                  <select
                    value={emailAccountId}
                    onChange={(e) => setEmailAccountId(e.target.value)}
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  >
                    {emailAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.emailAddress} ({acc.smtpHost})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-muted-foreground mb-1">
                    To (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    placeholder="lead@company.com, pm@company.com"
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1">CC</label>
                    <input
                      type="text"
                      value={emailCc}
                      onChange={(e) => setEmailCc(e.target.value)}
                      className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1">BCC</label>
                    <input
                      type="text"
                      value={emailBcc}
                      onChange={(e) => setEmailBcc(e.target.value)}
                      className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-muted-foreground mb-1">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  />
                </div>

                <label className="flex min-h-[36px] items-center gap-2 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={attachPdf}
                    onChange={(e) => setAttachPdf(e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  Attach PDF version of this report
                </label>

                <label className="flex min-h-[36px] items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={confirmSend}
                    onChange={(e) => setConfirmSend(e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  I confirm sending this report to the listed recipients.
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEmailModalOpen(false)}
                    className="min-h-[40px] rounded-md border px-4 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSendEmail}
                    disabled={!confirmSend || !emailTo.trim() || isSendingEmail}
                    className="min-h-[40px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
                  >
                    {isSendingEmail ? "Sending..." : "Send Email"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ToolbarButton({
  children,
  label,
  active,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`inline-flex h-9 w-9 items-center justify-center rounded transition-colors ${
        active
          ? "bg-foreground text-background"
          : "text-muted-foreground hover:bg-accent hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function htmlToMarkdownClient(html: string): string {
  return html
    .replace(/<h2>/gi, "\n## ")
    .replace(/<\/h2>/gi, "\n")
    .replace(/<h3>/gi, "\n### ")
    .replace(/<\/h3>/gi, "\n")
    .replace(/<strong>/gi, "**")
    .replace(/<\/strong>/gi, "**")
    .replace(/<em>/gi, "_")
    .replace(/<\/em>/gi, "_")
    .replace(/<hr\s*\/?>/gi, "\n* * *\n")
    .replace(/<li><p>/gi, "\n* ")
    .replace(/<\/p><\/li>/gi, "")
    .replace(/<li>/gi, "\n* ")
    .replace(/<\/li>/gi, "")
    .replace(/<\/?ul>/gi, "\n")
    .replace(/<p>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
