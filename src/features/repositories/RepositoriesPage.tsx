import { useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  FolderPlus,
  FolderSearch,
  GitBranch,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { DiscoverySummary, Repository } from "@/types/repository";
import { useAppStore } from "@/stores/useAppStore";

interface RepositoriesPageProps {
  repositories: Repository[];
  isLoading: boolean;
  onRegisterRepo: (path: string) => Promise<void>;
  onDiscoverRepos: (rootPath: string) => Promise<DiscoverySummary>;
  onRefreshRepo: (id: string) => Promise<void>;
  onToggleEnabled: (id: string, enabled: boolean) => Promise<void>;
  onRemoveRepo: (id: string) => Promise<void>;
}

type StatusFilter = "all" | "enabled" | "disabled" | "issues";

export function RepositoriesPage({
  repositories,
  isLoading,
  onRegisterRepo,
  onDiscoverRepos,
  onRefreshRepo,
  onToggleEnabled,
  onRemoveRepo,
}: RepositoriesPageProps) {
  const searchQuery = useAppStore((s) => s.searchQuery);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [manualPath, setManualPath] = useState("");
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null,
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredRepos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return repositories.filter((repo) => {
      if (filter === "enabled" && !repo.isEnabled) return false;
      if (filter === "disabled" && repo.isEnabled) return false;
      if (filter === "issues" && repo.healthStatus === "healthy") return false;
      if (!q) return true;
      return (
        repo.name.toLowerCase().includes(q) ||
        repo.path.toLowerCase().includes(q) ||
        (repo.currentBranch?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [repositories, filter, searchQuery]);

  const handlePickSingleRepo = async () => {
    setFeedback(null);
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Select Git Repository Folder",
    });
    if (typeof selected !== "string") return;

    setBusyMessage("Registering repository...");
    try {
      await onRegisterRepo(selected);
      setFeedback({ type: "ok", text: `Registered ${selected}` });
    } catch (err) {
      setFeedback({ type: "err", text: getErrorMessage(err) });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleScanParentFolder = async () => {
    setFeedback(null);
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Select Parent Directory to Discover Git Repositories",
    });
    if (typeof selected !== "string") return;

    setBusyMessage(`Scanning ${selected}...`);
    try {
      const result = await onDiscoverRepos(selected);
      setFeedback({
        type: "ok",
        text: `Discovered ${result.discoveredCount} repositories: ${result.addedCount} added, ${result.skippedExistingCount} already registered.`,
      });
    } catch (err) {
      setFeedback({ type: "err", text: getErrorMessage(err) });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualPath.trim()) return;
    setFeedback(null);
    setBusyMessage("Registering repository...");
    try {
      await onRegisterRepo(manualPath.trim());
      setManualPath("");
      setFeedback({ type: "ok", text: "Repository registered." });
    } catch (err) {
      setFeedback({ type: "err", text: getErrorMessage(err) });
    } finally {
      setBusyMessage(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Repositories</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Register local Git repositories or scan parent directories for nested projects.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePickSingleRepo}
            disabled={Boolean(busyMessage)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            <FolderPlus className="h-4 w-4" />
            Add Repository
          </button>
          <button
            type="button"
            onClick={handleScanParentFolder}
            disabled={Boolean(busyMessage)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md border bg-card px-3.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
          >
            <FolderSearch className="h-4 w-4" />
            Scan Folder
          </button>
        </div>
      </div>

      <form onSubmit={handleManualSubmit} className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={manualPath}
          onChange={(e) => setManualPath(e.target.value)}
          placeholder="Paste an absolute local repository path..."
          className="h-11 flex-1 rounded-md border bg-card px-3 text-sm font-mono outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          type="submit"
          disabled={!manualPath.trim() || Boolean(busyMessage)}
          className="min-h-[44px] rounded-md border bg-card px-4 text-sm font-medium hover:bg-accent disabled:opacity-50"
        >
          Register Path
        </button>
      </form>

      {busyMessage && (
        <div className="rounded-md border bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
          {busyMessage}
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-md border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-destructive/40 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(["all", "enabled", "disabled", "issues"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`min-h-[36px] rounded-md px-3 text-xs font-medium capitalize transition-colors ${
              filter === tab
                ? "bg-foreground text-background"
                : "border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="rounded-md border bg-card p-8 text-center text-sm text-muted-foreground">
          Loading repositories...
        </div>
      ) : filteredRepos.length === 0 ? (
        <div className="rounded-md border bg-card p-10 text-center text-sm text-muted-foreground">
          No repositories match your current filter.
        </div>
      ) : (
        <div className="divide-y rounded-md border bg-card">
          {filteredRepos.map((repo) => (
            <div
              key={repo.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-semibold">{repo.name}</span>
                  <span
                    className={`text-xs font-medium ${
                      repo.healthStatus === "healthy"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-destructive"
                    }`}
                  >
                    {repo.healthStatus}
                  </span>
                  {repo.currentBranch && (
                    <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
                      <GitBranch className="h-3 w-3" />
                      {repo.currentBranch}
                    </span>
                  )}
                  {repo.isWorktree && (
                    <span className="text-xs text-muted-foreground">(worktree)</span>
                  )}
                </div>

                <div className="truncate font-mono text-xs text-muted-foreground">
                  {repo.path}
                </div>

                {repo.lastCommitMessage ? (
                  <div className="truncate text-xs text-muted-foreground">
                    Latest: <span className="text-foreground">{repo.lastCommitMessage}</span>
                    {repo.lastCommitDate
                      ? ` (${new Date(repo.lastCommitDate).toLocaleString()})`
                      : ""}
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">
                    {repo.statusMessage ?? "No commits yet"}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label className="flex min-h-[44px] items-center gap-2 px-2 text-xs text-muted-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={repo.isEnabled}
                    onChange={(e) => onToggleEnabled(repo.id, e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  Enabled
                </label>

                <button
                  type="button"
                  onClick={() => onRefreshRepo(repo.id)}
                  aria-label={`Refresh ${repo.name}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border hover:bg-accent"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>

                {confirmDeleteId === repo.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await onRemoveRepo(repo.id);
                        setConfirmDeleteId(null);
                      }}
                      className="min-h-[40px] rounded-md bg-destructive px-3 text-xs font-medium text-destructive-foreground"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[40px] rounded-md border px-3 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(repo.id)}
                    aria-label={`Remove ${repo.name}`}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function getErrorMessage(err: unknown): string {
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}
