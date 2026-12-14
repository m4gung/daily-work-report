import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Code2,
  Copy,
  DownloadCloud,
  FileCode2,
  FolderOpen,
  GitBranch,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Terminal,
  Trash2,
} from "lucide-react";
import { ContextMenu, type ContextMenuItem } from "@/components/ui/ContextMenu";
import { getRepoDisplayName, RepositoryCombobox } from "@/components/ui/RepositoryCombobox";
import type {
  GitCommitDetails,
  GitGraphCommit,
  GitWorkspaceStatus,
  Repository,
  UncommittedFile,
} from "@/types/repository";
import { CommitGraphView } from "./CommitGraphView";

interface GitWorkspacePageProps {
  repositories: Repository[];
  onCloneRepo: (url: string, targetDir: string) => Promise<Repository>;
  onLoadStatus: (repositoryId: string) => Promise<GitWorkspaceStatus>;
  onLoadGraph: (
    repositoryId: string,
    limit?: number,
    search?: string,
  ) => Promise<GitGraphCommit[]>;
  onLoadCommitDetails: (
    repositoryId: string,
    commitHash: string,
  ) => Promise<GitCommitDetails>;
  onLoadCommitFileDiff: (
    repositoryId: string,
    commitHash: string,
    filePath: string,
  ) => Promise<string>;
  onLoadDiff: (
    repositoryId: string,
    filePath: string,
    staged: boolean,
  ) => Promise<string>;
  onStageFiles: (
    repositoryId: string,
    paths: string[],
    all: boolean,
  ) => Promise<void>;
  onUnstageFiles: (
    repositoryId: string,
    paths: string[],
    all: boolean,
  ) => Promise<void>;
  onDiscardFile: (
    repositoryId: string,
    filePath: string,
    isUntracked: boolean,
    confirmed: boolean,
  ) => Promise<void>;
  onCommit: (
    repositoryId: string,
    message: string,
    amend: boolean,
  ) => Promise<string>;
  onCreateBranch: (
    repositoryId: string,
    name: string,
    checkout: boolean,
  ) => Promise<void>;
  onCheckoutBranch: (repositoryId: string, name: string) => Promise<void>;
  onDeleteBranch: (
    repositoryId: string,
    name: string,
    force: boolean,
    confirmed: boolean,
  ) => Promise<void>;
  onSyncRemote: (
    repositoryId: string,
    action: "fetch" | "pull" | "push",
  ) => Promise<string>;
  onManageStash: (params: {
    repositoryId: string;
    action: "push" | "apply" | "pop" | "drop";
    message?: string;
    stashRef?: string;
    includeUntracked: boolean;
  }) => Promise<string>;
  initialRepositoryId?: string | null;
  onOpenTerminal?: (repositoryId: string) => Promise<void>;
  onOpenEditor?: (repositoryId: string, relativeFilePath?: string) => Promise<void>;
  onRevealInFinder?: (repositoryId: string) => Promise<void>;
}

type WorkspaceTab = "graph" | "changes" | "branches" | "stashes";

const CONVENTIONAL_TYPES = [
  "feat",
  "fix",
  "refactor",
  "test",
  "docs",
  "perf",
  "build",
  "ci",
  "chore",
];

export function GitWorkspacePage({
  repositories,
  onCloneRepo,
  onLoadStatus,
  onLoadGraph,
  onLoadCommitDetails,
  onLoadCommitFileDiff,
  onLoadDiff,
  onStageFiles,
  onUnstageFiles,
  onDiscardFile,
  onCommit,
  onCreateBranch,
  onCheckoutBranch,
  onDeleteBranch,
  onSyncRemote,
  onManageStash,
  initialRepositoryId,
  onOpenTerminal,
  onOpenEditor,
  onRevealInFinder,
}: GitWorkspacePageProps) {
  const [selectedRepoId, setSelectedRepoId] = useState<string>(initialRepositoryId ?? "");
  const [tab, setTab] = useState<WorkspaceTab>("graph");
  const [status, setStatus] = useState<GitWorkspaceStatus | null>(null);
  const [graphCommits, setGraphCommits] = useState<GitGraphCommit[]>([]);
  const [loadingGraph, setLoadingGraph] = useState<boolean>(false);
  const [selectedFile, setSelectedFile] = useState<{
    path: string;
    staged: boolean;
  } | null>(null);
  const [diffText, setDiffText] = useState<string>("");
  const [commitType, setCommitType] = useState<string>("feat");
  const [commitMessage, setCommitMessage] = useState<string>("");
  const [amend, setAmend] = useState<boolean>(false);

  const [newBranchName, setNewBranchName] = useState<string>("");
  const [stashMessage, setStashMessage] = useState<string>("");
  const [includeUntrackedStash, setIncludeUntrackedStash] = useState<boolean>(true);

  const [cloneOpen, setCloneOpen] = useState<boolean>(false);
  const [cloneUrl, setCloneUrl] = useState<string>("");
  const [cloneTarget, setCloneTarget] = useState<string>("");

  const [confirmDiscard, setConfirmDiscard] = useState<UncommittedFile | null>(null);
  const [confirmDeleteBranch, setConfirmDeleteBranch] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [repoContext, setRepoContext] = useState<{
    x: number;
    y: number;
    repo: Repository;
  } | null>(null);
  const [fileContext, setFileContext] = useState<{
    x: number;
    y: number;
    file: UncommittedFile;
    staged: boolean;
  } | null>(null);

  useEffect(() => {
    if (initialRepositoryId) {
      setSelectedRepoId(initialRepositoryId);
    }
  }, [initialRepositoryId]);

  const activeRepoId = selectedRepoId || repositories[0]?.id || "";

  const refreshWorkspace = async (repoId = activeRepoId, graphSearch?: string) => {
    if (!repoId) return;
    setErrorMsg(null);
    setLoadingGraph(true);
    try {
      const [nextStatus, nextGraph] = await Promise.all([
        onLoadStatus(repoId),
        onLoadGraph(repoId, 150, graphSearch),
      ]);
      setStatus(nextStatus);
      setGraphCommits(nextGraph);
    } catch (err) {
      setErrorMsg(getErr(err));
    } finally {
      setLoadingGraph(false);
    }
  };

  useEffect(() => {
    if (activeRepoId) {
      setSelectedFile(null);
      setDiffText("");
      void refreshWorkspace(activeRepoId);
    }
  }, [activeRepoId]);

  const handleSelectFile = async (filePath: string, staged: boolean) => {
    if (!activeRepoId) return;
    setSelectedFile({ path: filePath, staged });
    try {
      const diff = await onLoadDiff(activeRepoId, filePath, staged);
      setDiffText(diff || "No diff output.");
    } catch (err) {
      setDiffText(getErr(err));
    }
  };

  const stagedFiles =
    status?.files.filter(
      (f) => f.indexStatus !== " " && f.indexStatus !== "?",
    ) ?? [];
  const unstagedFiles =
    status?.files.filter(
      (f) => f.worktreeStatus !== " " || f.indexStatus === "?",
    ) ?? [];

  const handleCommit = async () => {
    if (!activeRepoId || !commitMessage.trim()) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusy("Creating commit...");
    try {
      await onCommit(activeRepoId, commitMessage, amend);
      setCommitMessage("");
      setAmend(false);
      setFeedback("Commit created.");
      await refreshWorkspace();
    } catch (err) {
      setErrorMsg(getErr(err));
    } finally {
      setBusy(null);
    }
  };

  const handleSync = async (action: "fetch" | "pull" | "push") => {
    if (!activeRepoId) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusy(`Running git ${action}...`);
    try {
      const out = await onSyncRemote(activeRepoId, action);
      setFeedback(out.trim() || `git ${action} completed.`);
      await refreshWorkspace();
    } catch (err) {
      setErrorMsg(getErr(err));
    } finally {
      setBusy(null);
    }
  };

  const handleClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneUrl.trim() || !cloneTarget.trim()) return;
    setErrorMsg(null);
    setBusy("Cloning repository...");
    try {
      const repo = await onCloneRepo(cloneUrl.trim(), cloneTarget.trim());
      setCloneOpen(false);
      setCloneUrl("");
      setCloneTarget("");
      setSelectedRepoId(repo.id);
      setFeedback(`Cloned and registered "${repo.name}".`);
    } catch (err) {
      setErrorMsg(getErr(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Top Workspace Bar */}
      <div className="flex flex-col gap-3 border-b pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <RepositoryCombobox
            repositories={repositories}
            value={activeRepoId}
            onChange={(id) => setSelectedRepoId(id)}
            onContextMenuRepo={(e, repo) => {
              e.preventDefault();
              setRepoContext({ x: e.clientX, y: e.clientY, repo });
            }}
            placeholder={
              repositories.length === 0
                ? "No repositories registered"
                : "Search or select repository..."
            }
          />

          <button
            type="button"
            onClick={() => refreshWorkspace()}
            aria-label="Refresh Git workspace"
            title="Refresh Git workspace"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border bg-card hover:bg-accent"
          >
            <RefreshCw className="h-4 w-4" />
          </button>

          {onOpenTerminal && activeRepoId && (
            <button
              type="button"
              onClick={() => void onOpenTerminal(activeRepoId).catch((err) => setErrorMsg(getErr(err)))}
              title="Open repository in Terminal"
              aria-label="Open repository in Terminal"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border bg-card px-2.5 text-xs font-medium hover:bg-accent"
            >
              <Terminal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Terminal</span>
            </button>
          )}

          {onOpenEditor && activeRepoId && (
            <button
              type="button"
              onClick={() => void onOpenEditor(activeRepoId).catch((err) => setErrorMsg(getErr(err)))}
              title="Open repository in Editor"
              aria-label="Open repository in Editor"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border bg-card px-2.5 text-xs font-medium hover:bg-accent"
            >
              <Code2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Editor</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSync("fetch")}
            disabled={!activeRepoId || Boolean(busy)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border bg-card px-3 text-xs font-medium hover:bg-accent disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Fetch
          </button>
          <button
            type="button"
            onClick={() => handleSync("pull")}
            disabled={!activeRepoId || Boolean(busy)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border bg-card px-3 text-xs font-medium hover:bg-accent disabled:opacity-50"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            Pull
          </button>
          <button
            type="button"
            onClick={() => handleSync("push")}
            disabled={!activeRepoId || Boolean(busy)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border bg-card px-3 text-xs font-medium hover:bg-accent disabled:opacity-50"
          >
            <ArrowUpFromLine className="h-3.5 w-3.5" />
            Push
          </button>
          <button
            type="button"
            onClick={() => setCloneOpen((v) => !v)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-foreground px-3.5 text-xs font-medium text-background hover:opacity-90"
          >
            <DownloadCloud className="h-3.5 w-3.5" />
            Clone Repo
          </button>
        </div>
      </div>

      {cloneOpen && (
        <form
          onSubmit={handleClone}
          className="rounded-md border bg-card p-4 space-y-3"
        >
          <div className="text-sm font-semibold">Clone Remote Repository</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              value={cloneUrl}
              onChange={(e) => setCloneUrl(e.target.value)}
              placeholder="https://github.com/org/repo.git or git@..."
              className="h-10 rounded-md border bg-background px-3 font-mono text-xs"
            />
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={cloneTarget}
                onChange={(e) => setCloneTarget(e.target.value)}
                placeholder="Destination directory path..."
                className="h-10 flex-1 rounded-md border bg-background px-3 font-mono text-xs"
              />
              <button
                type="button"
                onClick={async () => {
                  const dir = await open({ directory: true, multiple: false });
                  if (typeof dir === "string") setCloneTarget(dir);
                }}
                className="h-10 rounded-md border px-3 text-xs hover:bg-accent"
              >
                Browse
              </button>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={Boolean(busy)}
              className="min-h-[40px] rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
            >
              Clone & Register
            </button>
            <button
              type="button"
              onClick={() => setCloneOpen(false)}
              className="min-h-[40px] rounded-md border px-3 text-xs"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {busy && (
        <div className="rounded-md border bg-muted/60 px-4 py-2.5 text-sm">
          {busy}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {errorMsg}
        </div>
      )}
      {feedback && (
        <div className="rounded-md border bg-card px-4 py-2.5 text-sm">
          {feedback}
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["graph", `Graph (${graphCommits.length})`],
            ["changes", `Changes (${status?.files.length ?? 0})`],
            ["branches", `Branches (${status?.branches.length ?? 0})`],
            ["stashes", `Stashes (${status?.stashes.length ?? 0})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-[38px] rounded-md px-3.5 text-xs font-medium transition-colors ${
              tab === id
                ? "bg-foreground text-background"
                : "border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!activeRepoId ? (
        <div className="rounded-md border bg-card p-10 text-center text-sm text-muted-foreground">
          Register or clone a Git repository to open the Git Workspace.
        </div>
      ) : tab === "graph" ? (
        <CommitGraphView
          repositoryId={activeRepoId}
          commits={graphCommits}
          isLoading={loadingGraph}
          onSearch={(q) => void refreshWorkspace(activeRepoId, q)}
          onLoadCommitDetails={onLoadCommitDetails}
          onLoadCommitFileDiff={onLoadCommitFileDiff}
          onOpenTerminal={
            onOpenTerminal
              ? () => void onOpenTerminal(activeRepoId).catch((err) => setErrorMsg(getErr(err)))
              : undefined
          }
          onOpenEditor={
            onOpenEditor
              ? () => void onOpenEditor(activeRepoId).catch((err) => setErrorMsg(getErr(err)))
              : undefined
          }
          onOpenFileInEditor={
            onOpenEditor
              ? (filePath) =>
                  void onOpenEditor(activeRepoId, filePath).catch((err) => setErrorMsg(getErr(err)))
              : undefined
          }
          onCreateBranchFromCommit={(shortHash) => {
            setTab("branches");
            setNewBranchName(`branch-${shortHash}`);
          }}
        />
      ) : tab === "changes" ? (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: Staged, Unstaged, Commit */}
          <div className="lg:col-span-5 space-y-4">
            {/* Staged */}
            <div className="rounded-md border bg-card">
              <div className="flex items-center justify-between border-b px-4 py-2.5">
                <span className="text-xs font-semibold">
                  Staged Changes ({stagedFiles.length})
                </span>
                {stagedFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onUnstageFiles(activeRepoId, [], true);
                      await refreshWorkspace();
                    }}
                    className="text-xs text-primary hover:underline"
                  >
                    Unstage All
                  </button>
                )}
              </div>
              <div className="divide-y max-h-48 overflow-y-auto">
                {stagedFiles.length === 0 ? (
                  <div className="p-4 text-xs text-muted-foreground">
                    No staged changes.
                  </div>
                ) : (
                  stagedFiles.map((f) => (
                    <div
                      key={`staged-${f.filePath}`}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setFileContext({ x: e.clientX, y: e.clientY, file: f, staged: true });
                      }}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/30"
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectFile(f.filePath, true)}
                        className="truncate font-mono text-left flex-1 hover:text-primary"
                      >
                        {f.filePath}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await onUnstageFiles(activeRepoId, [f.filePath], false);
                          await refreshWorkspace();
                        }}
                        aria-label={`Unstage ${f.filePath}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded border hover:bg-accent"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Unstaged / Untracked */}
            <div className="rounded-md border bg-card">
              <div className="flex items-center justify-between border-b px-4 py-2.5">
                <span className="text-xs font-semibold">
                  Working Tree Changes ({unstagedFiles.length})
                </span>
                {unstagedFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onStageFiles(activeRepoId, [], true);
                      await refreshWorkspace();
                    }}
                    className="text-xs text-primary hover:underline"
                  >
                    Stage All
                  </button>
                )}
              </div>
              <div className="divide-y max-h-56 overflow-y-auto">
                {unstagedFiles.length === 0 ? (
                  <div className="p-4 text-xs text-muted-foreground">
                    Working tree is clean.
                  </div>
                ) : (
                  unstagedFiles.map((f) => (
                    <div
                      key={`unstaged-${f.filePath}`}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setFileContext({ x: e.clientX, y: e.clientY, file: f, staged: false });
                      }}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/30"
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectFile(f.filePath, false)}
                        className="truncate font-mono text-left flex-1 hover:text-primary"
                      >
                        {f.filePath}
                      </button>
                      <span className="text-[11px] text-muted-foreground shrink-0">
                        {f.category}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await onStageFiles(activeRepoId, [f.filePath], false);
                          await refreshWorkspace();
                        }}
                        aria-label={`Stage ${f.filePath}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded border hover:bg-accent"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDiscard(f)}
                        aria-label={`Discard ${f.filePath}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded border text-destructive hover:bg-destructive/10"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Commit Box */}
            <div className="rounded-md border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Commit Staged Changes</span>
                <div className="flex items-center gap-1">
                  <select
                    value={commitType}
                    onChange={(e) => setCommitType(e.target.value)}
                    aria-label="Conventional commit type"
                    className="h-8 rounded border bg-background px-2 text-xs"
                  >
                    {CONVENTIONAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setCommitMessage((prev) =>
                        prev.startsWith(`${commitType}:`)
                          ? prev
                          : `${commitType}: ${prev}`,
                      )
                    }
                    className="h-8 rounded border px-2 text-xs hover:bg-accent"
                  >
                    Insert Prefix
                  </button>
                </div>
              </div>

              <textarea
                rows={3}
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="Write a clear commit message..."
                className="w-full rounded-md border bg-background p-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
              />

              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={amend}
                    onChange={(e) => setAmend(e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  Amend previous commit
                </label>

                <button
                  type="button"
                  onClick={handleCommit}
                  disabled={!commitMessage.trim() || Boolean(busy)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  Commit
                </button>
              </div>
            </div>
          </div>

          {/* Right: Diff Viewer */}
          <div className="lg:col-span-7 rounded-md border bg-card flex flex-col">
            <div className="border-b px-4 py-3 text-xs font-mono text-muted-foreground">
              {selectedFile
                ? `${selectedFile.path} (${selectedFile.staged ? "staged" : "working tree"})`
                : "Select a file to inspect its unified diff"}
            </div>
            <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed max-h-[540px]">
              {diffText ? (
                diffText.split("\n").map((line, i) => {
                  const tone = line.startsWith("+") && !line.startsWith("+++")
                    ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                    : line.startsWith("-") && !line.startsWith("---")
                      ? "text-destructive bg-destructive/10"
                      : line.startsWith("@@")
                        ? "text-primary"
                        : "text-foreground/85";
                  return (
                    <div key={i} className={`px-1 ${tone}`}>
                      {line || " "}
                    </div>
                  );
                })
              ) : (
                <span className="text-muted-foreground">No file selected.</span>
              )}
            </pre>
          </div>
        </div>
      ) : tab === "branches" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 rounded-md border bg-card p-4">
            <input
              type="text"
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              placeholder="New branch name (e.g. feat/git-graph)"
              className="h-10 flex-1 min-w-[200px] rounded-md border bg-background px-3 font-mono text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                if (!newBranchName.trim()) return;
                try {
                  await onCreateBranch(activeRepoId, newBranchName.trim(), true);
                  setNewBranchName("");
                  setFeedback("Branch created and checked out.");
                  await refreshWorkspace();
                } catch (err) {
                  setErrorMsg(getErr(err));
                }
              }}
              className="min-h-[40px] rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
            >
              Create & Checkout
            </button>
          </div>

          <div className="divide-y rounded-md border bg-card">
            {(status?.branches ?? []).map((b) => (
              <div
                key={b.name}
                className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span className={b.isCurrent ? "font-bold text-primary" : ""}>
                      {b.name}
                    </span>
                    {b.isCurrent && (
                      <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-sans font-medium text-primary">
                        current
                      </span>
                    )}
                    {b.upstream && (
                      <span className="text-muted-foreground">
                        tracks {b.upstream}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!b.isCurrent && !b.isRemote && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await onCheckoutBranch(activeRepoId, b.name);
                            await refreshWorkspace();
                          } catch (err) {
                            setErrorMsg(getErr(err));
                          }
                        }}
                        className="min-h-[36px] rounded border px-3 text-xs hover:bg-accent"
                      >
                        Checkout
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteBranch(b.name)}
                        aria-label={`Delete branch ${b.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded border text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-card p-4">
            <input
              type="text"
              value={stashMessage}
              onChange={(e) => setStashMessage(e.target.value)}
              placeholder="Optional stash message..."
              className="h-10 flex-1 min-w-[200px] rounded-md border bg-background px-3 text-sm"
            />
            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground px-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeUntrackedStash}
                onChange={(e) => setIncludeUntrackedStash(e.target.checked)}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              Include untracked
            </label>
            <button
              type="button"
              onClick={async () => {
                try {
                  await onManageStash({
                    repositoryId: activeRepoId,
                    action: "push",
                    message: stashMessage,
                    includeUntracked: includeUntrackedStash,
                  });
                  setStashMessage("");
                  await refreshWorkspace();
                } catch (err) {
                  setErrorMsg(getErr(err));
                }
              }}
              className="min-h-[40px] rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
            >
              Create Stash
            </button>
          </div>

          <div className="divide-y rounded-md border bg-card">
            {(status?.stashes ?? []).length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No stashes found.
              </div>
            ) : (
              status!.stashes.map((s) => (
                <div
                  key={s.reference}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div>
                    <span className="font-mono text-primary">{s.reference}</span>{" "}
                    <span>{s.message}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await onManageStash({
                          repositoryId: activeRepoId,
                          action: "apply",
                          stashRef: s.reference,
                          includeUntracked: false,
                        });
                        await refreshWorkspace();
                      }}
                      className="rounded border px-2.5 py-1 hover:bg-accent"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onManageStash({
                          repositoryId: activeRepoId,
                          action: "pop",
                          stashRef: s.reference,
                          includeUntracked: false,
                        });
                        await refreshWorkspace();
                      }}
                      className="rounded border px-2.5 py-1 hover:bg-accent"
                    >
                      Pop
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onManageStash({
                          repositoryId: activeRepoId,
                          action: "drop",
                          stashRef: s.reference,
                          includeUntracked: false,
                        });
                        await refreshWorkspace();
                      }}
                      className="rounded border px-2.5 py-1 text-destructive hover:bg-destructive/10"
                    >
                      Drop
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Confirmation Modals for Destructive Git Actions */}
      {confirmDiscard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-md border bg-card p-5 space-y-4">
            <h2 className="text-base font-semibold">Confirm Discard Changes</h2>
            <p className="text-sm text-muted-foreground">
              Discard all uncommitted changes to{" "}
              <span className="font-mono text-foreground">{confirmDiscard.filePath}</span>?
              This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscard(null)}
                className="min-h-[40px] rounded-md border px-4 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDiscard;
                  setConfirmDiscard(null);
                  await onDiscardFile(
                    activeRepoId,
                    target.filePath,
                    target.category === "untracked",
                    true,
                  );
                  await refreshWorkspace();
                }}
                className="min-h-[40px] rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground"
              >
                Discard File
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-md border bg-card p-5 space-y-4">
            <h2 className="text-base font-semibold">Confirm Delete Branch</h2>
            <p className="text-sm text-muted-foreground">
              Delete local branch{" "}
              <span className="font-mono text-foreground">{confirmDeleteBranch}</span>?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteBranch(null)}
                className="min-h-[40px] rounded-md border px-4 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const branchName = confirmDeleteBranch;
                  setConfirmDeleteBranch(null);
                  try {
                    await onDeleteBranch(activeRepoId, branchName, false, true);
                    await refreshWorkspace();
                  } catch (err) {
                    setErrorMsg(getErr(err));
                  }
                }}
                className="min-h-[40px] rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground"
              >
                Delete Branch
              </button>
            </div>
          </div>
        </div>
      )}

      <ContextMenu
        open={Boolean(repoContext)}
        x={repoContext?.x ?? 0}
        y={repoContext?.y ?? 0}
        title={repoContext ? getRepoDisplayName(repoContext.repo) : undefined}
        items={
          repoContext
            ? ([
                {
                  id: "repo-select",
                  label: "Switch to Repository",
                  icon: <GitBranch className="h-3.5 w-3.5" />,
                  onSelect: () => setSelectedRepoId(repoContext.repo.id),
                },
                {
                  id: "repo-terminal",
                  label: "Open in Terminal",
                  icon: <Terminal className="h-3.5 w-3.5" />,
                  dividerBefore: true,
                  disabled: !onOpenTerminal,
                  onSelect: () =>
                    void onOpenTerminal?.(repoContext.repo.id).catch((err) => setErrorMsg(getErr(err))),
                },
                {
                  id: "repo-editor",
                  label: "Open in Editor",
                  icon: <Code2 className="h-3.5 w-3.5" />,
                  disabled: !onOpenEditor,
                  onSelect: () =>
                    void onOpenEditor?.(repoContext.repo.id).catch((err) => setErrorMsg(getErr(err))),
                },
                {
                  id: "repo-reveal",
                  label: "Reveal in Finder",
                  icon: <FolderOpen className="h-3.5 w-3.5" />,
                  disabled: !onRevealInFinder,
                  onSelect: () =>
                    void onRevealInFinder?.(repoContext.repo.id).catch((err) => setErrorMsg(getErr(err))),
                },
                {
                  id: "repo-copy-path",
                  label: "Copy Repository Path",
                  icon: <Copy className="h-3.5 w-3.5" />,
                  dividerBefore: true,
                  onSelect: () => navigator.clipboard?.writeText(repoContext.repo.path),
                },
              ] as ContextMenuItem[])
            : []
        }
        onClose={() => setRepoContext(null)}
      />

      <ContextMenu
        open={Boolean(fileContext)}
        x={fileContext?.x ?? 0}
        y={fileContext?.y ?? 0}
        title={fileContext?.file.filePath}
        items={
          fileContext
            ? ([
                {
                  id: "file-diff",
                  label: "View Diff",
                  icon: <FileCode2 className="h-3.5 w-3.5" />,
                  onSelect: () => void handleSelectFile(fileContext.file.filePath, fileContext.staged),
                },
                {
                  id: "file-editor",
                  label: "Open File in Editor",
                  icon: <Code2 className="h-3.5 w-3.5" />,
                  disabled: !onOpenEditor || !activeRepoId,
                  onSelect: () =>
                    void onOpenEditor?.(activeRepoId, fileContext.file.filePath).catch((err) =>
                      setErrorMsg(getErr(err)),
                    ),
                },
                {
                  id: "file-copy-path",
                  label: "Copy Relative Path",
                  icon: <Copy className="h-3.5 w-3.5" />,
                  onSelect: () => navigator.clipboard?.writeText(fileContext.file.filePath),
                },
                fileContext.staged
                  ? {
                      id: "file-unstage",
                      label: "Unstage File",
                      icon: <Minus className="h-3.5 w-3.5" />,
                      dividerBefore: true,
                      onSelect: async () => {
                        await onUnstageFiles(activeRepoId, [fileContext.file.filePath], false);
                        await refreshWorkspace();
                      },
                    }
                  : {
                      id: "file-stage",
                      label: "Stage File",
                      icon: <Plus className="h-3.5 w-3.5" />,
                      dividerBefore: true,
                      onSelect: async () => {
                        await onStageFiles(activeRepoId, [fileContext.file.filePath], false);
                        await refreshWorkspace();
                      },
                    },
                ...(!fileContext.staged
                  ? [
                      {
                        id: "file-discard",
                        label: "Discard Changes...",
                        icon: <RotateCcw className="h-3.5 w-3.5" />,
                        danger: true,
                        onSelect: () => setConfirmDiscard(fileContext.file),
                      },
                    ]
                  : []),
              ] as ContextMenuItem[])
            : []
        }
        onClose={() => setFileContext(null)}
      />
    </div>
  );
}

function getErr(err: unknown): string {
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}
