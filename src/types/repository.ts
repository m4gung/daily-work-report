export interface GitEnvironmentStatus {
  available: boolean;
  version: string | null;
  error: string | null;
}

export interface Repository {
  id: string;
  name: string;
  alias?: string | null;
  path: string;
  currentBranch: string | null;
  isDetachedHead: boolean;
  isWorktree: boolean;
  remoteCount: number;
  lastCommitHash: string | null;
  lastCommitMessage: string | null;
  lastCommitDate: string | null;
  healthStatus: string;
  statusMessage: string | null;
  isEnabled: boolean;
  lastScannedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiscoverySummary {
  rootPath: string;
  discoveredCount: number;
  addedCount: number;
  skippedExistingCount: number;
  failedPaths: string[];
  repositories: Repository[];
}

export interface RepositoryScanWithRepo {
  id: string;
  repositoryId: string;
  repositoryName: string;
  status: string;
  commitsFound: number;
  errorMessage: string | null;
  startedAt: string;
}

export interface CommitFileRecord {
  id: string;
  commitId: string;
  filePath: string;
  changeStatus: string;
  insertions: number;
  deletions: number;
  isBinary: boolean;
}

export interface CommitRecord {
  id: string;
  repositoryId: string;
  repositoryName: string;
  commitHash: string;
  shortHash: string;
  message: string;
  authorName: string;
  authorEmail: string;
  authorDate: string;
  committerDate: string;
  branchName: string | null;
  parentHashes: string[];
  isMerge: boolean;
  insertions: number;
  deletions: number;
  files: CommitFileRecord[];
}

export interface DashboardSummary {
  totalRepositories: number;
  enabledRepositories: number;
  healthyRepositories: number;
  unavailableRepositories: number;
  totalCommitsStored: number;
  recentScans: RepositoryScanWithRepo[];
  recentCommits: CommitRecord[];
}

export type EditorPreference =
  | "vscode"
  | "cursor"
  | "zed"
  | "sublime"
  | "windsurf"
  | "custom";

export type TerminalPreference = "system" | "iterm2" | "warp" | "ghostty";

export type AccentTheme = "terracotta" | "cobalt" | "forest";

export interface AppSettings {
  timezone: string;
  theme: "light" | "dark" | "system";
  gitDateMode: "author" | "committer";
  defaultReportLanguage: "id" | "en";
  defaultEditor?: EditorPreference;
  customEditorCommand?: string;
  defaultTerminal?: TerminalPreference;
  accentTheme?: AccentTheme;
}

export interface CommitQueryFilter {
  repositoryIds?: string[];
  authorQuery?: string;
  startDate?: string;
  endDate?: string;
  dateMode?: "author" | "committer";
  includeMerges?: boolean;
  limit?: number;
}

export interface ScanCommitsResult {
  repositoriesScanned: number;
  commitsIndexed: number;
  failedRepositories: string[];
}

export interface UncommittedFile {
  filePath: string;
  indexStatus: string;
  worktreeStatus: string;
  category: string;
}

export interface RepositoryUncommittedStatus {
  repositoryId: string;
  repositoryName: string;
  repositoryPath: string;
  files: UncommittedFile[];
  error: string | null;
}

export interface ReportTemplate {
  id: string;
  name: string;
  description: string | null;
  templateType: string;
  schemaJson: string;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReportSection {
  id: string;
  reportId: string;
  repositoryId: string | null;
  sectionKey: string;
  title: string;
  content: string;
  sortOrder: number;
  isManuallyEdited: boolean;
}

export interface ReportActivity {
  id: string;
  reportId: string;
  sectionId: string | null;
  repositoryId: string | null;
  repositoryName: string | null;
  sourceType: string;
  sourceRefId: string | null;
  category: string;
  description: string;
  isIncluded: boolean;
  sortOrder: number;
}

export interface ReportRecord {
  id: string;
  title: string;
  periodId: string | null;
  templateId: string | null;
  status: string;
  generatedContentJson: string | null;
  editedContentJson: string | null;
  language: string;
  style: string;
  createdAt: string;
  updatedAt: string;
  sections: ReportSection[];
  activities: ReportActivity[];
}

export interface GenerateReportRequest {
  title?: string;
  templateId: string;
  language: string;
  style: string;
  startDate: string;
  endDate: string;
  timezone: string;
  dateMode: string;
  repositoryIds?: string[];
  authorQuery?: string;
  includeMerges: boolean;
}

export interface SaveReportRequest {
  id: string;
  title: string;
  status: string;
  editedContentJson: string | null;
  sections: ReportSection[];
  activities: ReportActivity[];
}

export interface AiProviderConfig {
  id: string;
  name: string;
  providerType: string;
  apiEndpoint: string;
  model: string;
  temperature: number;
  maxTokens: number;
  isDefault: boolean;
  allowDiffUpload: boolean;
  hasApiKey: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaveAiProviderRequest {
  id?: string;
  name: string;
  providerType: string;
  apiEndpoint: string;
  model: string;
  temperature: number;
  maxTokens: number;
  isDefault: boolean;
  allowDiffUpload: boolean;
  apiKey?: string;
}

export interface GenerateAiReportRequest {
  providerId: string;
  title?: string;
  templateId: string;
  language: string;
  style: string;
  startDate: string;
  endDate: string;
  timezone: string;
  dateMode: string;
  repositoryIds?: string[];
  authorQuery?: string;
  includeMerges: boolean;
}

export interface EmailAccount {
  id: string;
  provider: string;
  displayName: string;
  emailAddress: string;
  smtpHost: string | null;
  smtpPort: number | null;
  isDefault: boolean;
  hasPassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaveEmailAccountRequest {
  id?: string;
  provider: string;
  displayName: string;
  emailAddress: string;
  smtpHost: string;
  smtpPort: number;
  isDefault: boolean;
  password?: string;
}

export interface EmailDeliveryLog {
  id: string;
  reportId: string;
  accountId: string | null;
  recipientsJson: string;
  subject: string;
  status: string;
  errorMessage: string | null;
  sentAt: string;
}

export interface SendReportEmailRequest {
  reportId: string;
  accountId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  htmlBody: string;
  attachPdf: boolean;
  confirmed: boolean;
}

export interface WebAutomationFieldMapping {
  id: string;
  profileId: string;
  sourceField: string;
  targetSelector: string;
  actionType: string;
  staticValue: string | null;
  sortOrder: number;
}

export interface WebAutomationProfile {
  id: string;
  name: string;
  targetUrl: string;
  browserProfileKey: string;
  submitMode: "auto_fill_only" | "auto_submit";
  submitSelector: string | null;
  loginCheckSelector: string | null;
  isEnabled: boolean;
  hasLoginCredentials: boolean;
  loginUsername: string | null;
  mappings: WebAutomationFieldMapping[];
  createdAt: string;
  updatedAt: string;
}

export interface SaveWebProfileRequest {
  id?: string;
  name: string;
  targetUrl: string;
  browserProfileKey: string;
  submitMode: "auto_fill_only" | "auto_submit";
  submitSelector: string | null;
  loginCheckSelector: string | null;
  isEnabled: boolean;
  loginUsername?: string | null;
  loginPassword?: string | null;
  mappings: WebAutomationFieldMapping[];
}

export interface WebAutomationRun {
  id: string;
  profileId: string;
  reportId: string | null;
  status: string;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface RunWebAutomationRequest {
  profileId: string;
  reportId: string;
  confirmed: boolean;
}

export interface PickerSessionResult {
  pickedSelectors: string[];
}

export interface GitBranchInfo {
  name: string;
  isCurrent: boolean;
  isRemote: boolean;
  upstream: string | null;
  lastCommitShort: string;
}

export interface GitStashEntry {
  index: number;
  reference: string;
  message: string;
}

export interface GitWorkspaceStatus {
  branch: string | null;
  files: UncommittedFile[];
  branches: GitBranchInfo[];
  stashes: GitStashEntry[];
  remotes: string[];
}

export interface GitGraphCommit {
  commitHash: string;
  shortHash: string;
  parentHashes: string[];
  authorName: string;
  authorEmail: string;
  authorDate: string;
  committerName: string;
  committerEmail: string;
  committerDate: string;
  refs: string[];
  subject: string;
  body: string;
  isMerge: boolean;
}

export interface GitCommitFileChange {
  filePath: string;
  changeStatus: string;
  insertions: number;
  deletions: number;
  isBinary: boolean;
}

export interface GitCommitDetails {
  commit: GitGraphCommit;
  files: GitCommitFileChange[];
}
