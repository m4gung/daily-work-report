import { invoke } from "@tauri-apps/api/core";
import type {
  AiProviderConfig,
  AppSettings,
  CommitQueryFilter,
  CommitRecord,
  DashboardSummary,
  DiscoverySummary,
  EmailAccount,
  EmailDeliveryLog,
  GenerateAiReportRequest,
  GenerateReportRequest,
  GitCommitDetails,
  GitEnvironmentStatus,
  GitGraphCommit,
  GitWorkspaceStatus,
  PickerSessionResult,
  ReportRecord,
  ReportTemplate,
  Repository,
  RepositoryUncommittedStatus,
  RunWebAutomationRequest,
  SaveAiProviderRequest,
  SaveEmailAccountRequest,
  SaveReportRequest,
  SaveWebProfileRequest,
  ScanCommitsResult,
  SendReportEmailRequest,
  WebAutomationProfile,
  WebAutomationRun,
} from "@/types/repository";

export const tauriApi = {
  checkGitEnvironment: () =>
    invoke<GitEnvironmentStatus>("check_git_environment"),

  registerRepository: (path: string) =>
    invoke<Repository>("register_repository", { path }),

  discoverAndRegisterRepositories: (rootPath: string, maxDepth = 4) =>
    invoke<DiscoverySummary>("discover_and_register_repositories", {
      rootPath,
      maxDepth,
    }),

  listRepositories: () => invoke<Repository[]>("list_repositories"),

  refreshRepository: (id: string) =>
    invoke<Repository>("refresh_repository", { id }),

  refreshAllRepositories: () =>
    invoke<Repository[]>("refresh_all_repositories"),

  toggleRepositoryEnabled: (id: string, enabled: boolean) =>
    invoke<Repository>("toggle_repository_enabled", { id, enabled }),

  updateRepositoryAlias: (id: string, alias: string | null) =>
    invoke<Repository>("update_repository_alias", { id, alias }),

  openRepositoryInTerminal: (repositoryId: string) =>
    invoke<void>("open_repository_in_terminal", { repositoryId }),

  openRepositoryInEditor: (repositoryId: string, relativeFilePath?: string) =>
    invoke<void>("open_repository_in_editor", {
      repositoryId,
      relativeFilePath: relativeFilePath ?? null,
    }),

  revealRepositoryInFileManager: (repositoryId: string) =>
    invoke<void>("reveal_repository_in_file_manager", { repositoryId }),

  removeRepository: (id: string) => invoke<void>("remove_repository", { id }),

  getDashboardSummary: () =>
    invoke<DashboardSummary>("get_dashboard_summary"),

  getAppSettings: () => invoke<AppSettings>("get_app_settings"),

  updateAppSettings: (settings: AppSettings) =>
    invoke<AppSettings>("update_app_settings", { settings }),

  scanCommits: (params: {
    repositoryIds?: string[];
    sinceIso?: string;
    untilIso?: string;
    maxCount?: number;
  }) => invoke<ScanCommitsResult>("scan_commits", params),

  queryCommits: (filter: CommitQueryFilter) =>
    invoke<CommitRecord[]>("query_commits", { filter }),

  listCommitAuthors: () => invoke<string[]>("list_commit_authors"),

  getUncommittedActivities: () =>
    invoke<RepositoryUncommittedStatus[]>("get_uncommitted_activities"),

  listReportTemplates: () =>
    invoke<ReportTemplate[]>("list_report_templates"),

  generateDeterministicReport: (request: GenerateReportRequest) =>
    invoke<ReportRecord>("generate_deterministic_report", { request }),

  listReports: (statusFilter?: string) =>
    invoke<ReportRecord[]>("list_reports", { statusFilter }),

  getReport: (id: string) => invoke<ReportRecord>("get_report", { id }),

  saveReport: (request: SaveReportRequest) =>
    invoke<ReportRecord>("save_report", { request }),

  duplicateReport: (id: string) =>
    invoke<ReportRecord>("duplicate_report", { id }),

  deleteReport: (id: string) => invoke<void>("delete_report", { id }),

  listAiProviders: () => invoke<AiProviderConfig[]>("list_ai_providers"),

  saveAiProvider: (request: SaveAiProviderRequest) =>
    invoke<AiProviderConfig>("save_ai_provider", { request }),

  deleteAiProvider: (id: string) => invoke<void>("delete_ai_provider", { id }),

  generateAiReport: (request: GenerateAiReportRequest) =>
    invoke<ReportRecord>("generate_ai_report", { request }),

  exportReport: (reportId: string, format: string, targetPath: string) =>
    invoke<string>("export_report", { reportId, format, targetPath }),

  listEmailAccounts: () => invoke<EmailAccount[]>("list_email_accounts"),

  saveEmailAccount: (request: SaveEmailAccountRequest) =>
    invoke<EmailAccount>("save_email_account", { request }),

  deleteEmailAccount: (id: string) =>
    invoke<void>("delete_email_account", { id }),

  sendReportEmail: (request: SendReportEmailRequest) =>
    invoke<EmailDeliveryLog>("send_report_email", { request }),

  listEmailDeliveryLogs: (reportId?: string) =>
    invoke<EmailDeliveryLog[]>("list_email_delivery_logs", { reportId }),

  listWebProfiles: () => invoke<WebAutomationProfile[]>("list_web_profiles"),

  saveWebProfile: (request: SaveWebProfileRequest) =>
    invoke<WebAutomationProfile>("save_web_profile", { request }),

  deleteWebProfile: (id: string) => invoke<void>("delete_web_profile", { id }),

  openWebProfileBrowser: (profileId: string) =>
    invoke<PickerSessionResult>("open_web_profile_browser", { profileId }),

  runWebAutomation: (request: RunWebAutomationRequest) =>
    invoke<WebAutomationRun>("run_web_automation", { request }),

  listWebAutomationRuns: () =>
    invoke<WebAutomationRun[]>("list_web_automation_runs"),

  cloneGitRepository: (url: string, targetDir: string) =>
    invoke<Repository>("clone_git_repository", { url, targetDir }),

  getGitWorkspaceStatus: (repositoryId: string) =>
    invoke<GitWorkspaceStatus>("get_git_workspace_status", { repositoryId }),

  getGitFileDiff: (repositoryId: string, filePath: string, staged: boolean) =>
    invoke<string>("get_git_file_diff", { repositoryId, filePath, staged }),

  gitStageFiles: (repositoryId: string, paths: string[], all: boolean) =>
    invoke<void>("git_stage_files", { repositoryId, paths, all }),

  gitUnstageFiles: (repositoryId: string, paths: string[], all: boolean) =>
    invoke<void>("git_unstage_files", { repositoryId, paths, all }),

  gitDiscardFile: (
    repositoryId: string,
    filePath: string,
    isUntracked: boolean,
    confirmed: boolean,
  ) =>
    invoke<void>("git_discard_file", {
      repositoryId,
      filePath,
      isUntracked,
      confirmed,
    }),

  gitCommit: (repositoryId: string, message: string, amend: boolean) =>
    invoke<string>("git_commit", { repositoryId, message, amend }),

  gitCreateBranch: (repositoryId: string, name: string, checkout: boolean) =>
    invoke<void>("git_create_branch", { repositoryId, name, checkout }),

  gitCheckoutBranch: (repositoryId: string, name: string) =>
    invoke<void>("git_checkout_branch", { repositoryId, name }),

  gitDeleteBranch: (
    repositoryId: string,
    name: string,
    force: boolean,
    confirmed: boolean,
  ) =>
    invoke<void>("git_delete_branch", {
      repositoryId,
      name,
      force,
      confirmed,
    }),

  gitSyncRemote: (repositoryId: string, action: "fetch" | "pull" | "push") =>
    invoke<string>("git_sync_remote", { repositoryId, action }),

  gitManageStash: (params: {
    repositoryId: string;
    action: "push" | "apply" | "pop" | "drop";
    message?: string;
    stashRef?: string;
    includeUntracked: boolean;
  }) => invoke<string>("git_manage_stash", params),

  getGitCommitGraph: (repositoryId: string, limit = 150, search?: string) =>
    invoke<GitGraphCommit[]>("get_git_commit_graph", {
      repositoryId,
      limit,
      search,
    }),

  getGitCommitDetails: (repositoryId: string, commitHash: string) =>
    invoke<GitCommitDetails>("get_git_commit_details", {
      repositoryId,
      commitHash,
    }),

  getGitCommitFileDiff: (
    repositoryId: string,
    commitHash: string,
    filePath: string,
  ) =>
    invoke<string>("get_git_commit_file_diff", {
      repositoryId,
      commitHash,
      filePath,
    }),
};
