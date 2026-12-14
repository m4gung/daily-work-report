import { useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Check,
  Code2,
  Copy,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  GitBranch,
  Pencil,
  RefreshCw,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { ContextMenu, type ContextMenuItem } from "@/components/ui/ContextMenu";
import { getRepoDisplayName } from "@/components/ui/RepositoryCombobox";
import type { DiscoverySummary, Repository } from "@/types/repository";
import { useAppStore } from "@/stores/useAppStore";

interface RepositoriesPageProps {
  repositories: Repository[];
  isLoading: boolean;
  onRegisterRepo: (path: string) => Promise<void>;
  onDiscoverRepos: (rootPath: string) => Promise<DiscoverySummary>;
  onRefreshRepo: (id: string) => Promise<void>;
  onToggleEnabled: (id: string, enabled: boolean) => Promise<void>;
  onUpdateAlias?: (id: string, alias: string | null) => Promise<void>;
  onOpenTerminal?: (id: string) => Promise<void>;
  onOpenEditor?: (id: string) => Promise<void>;
  onRevealInFinder?: (id: string) => Promise<void>;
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
  onUpdateAlias,
  onOpenTerminal,
  onOpenEditor,
  onRevealInFinder,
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
  const [editingAliasId, setEditingAliasId] = useState<string | null>(null);
  const [aliasDraft, setAliasDraft] = useState("");
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    repo: Repository;
  } | null>(null);

  const filteredRepos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return repositories.filter((repo) => {
      if (filter === "enabled" && !repo.isEnabled) return false;
      if (filter === "disabled" && repo.isEnabled) return false;
      if (filter === "issues" && repo.healthStatus === "healthy") return false;
      if (!q) return true;
      return (
        repo.name.toLowerCase().includes(q) ||
        (repo.alias?.toLowerCase().includes(q) ?? false) ||
        repo.path.toLowerCase().includes(q) ||
        (repo.currentBranch?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [repositories, filter, searchQuery]);

  const handleSaveAlias = async (repoId: string) => {
    if (!onUpdateAlias) return;
    try {
      await onUpdateAlias(repoId, aliasDraft.trim() || null);
      setEditingAliasId(null);
      setFeedback({ type: "ok", text: "Repository alias updated." });
    } catch (err) {
      setFeedback({ type: "err", text: getErrorMessage(err) });
    }
  };

  const runRepoAction = async (fn: () => Promise<void>) => {
    setFeedback(null);
    try {
      await fn();
    } catch (err) {
      setFeedback({ type: "err", text: getErrorMessage(err) });
    }
  };

  const contextItems: ContextMenuItem[] = contextMenu
    ? [
        {
          id: "open-terminal",
          label: "Open in Terminal",
          icon: <Terminal className="h-3.5 w-3.5" />,
          disabled: !onOpenTerminal,
          onSelect: () => onOpenTerminal && runRepoAction(() => onOpenTerminal(contextMenu.repo.id)),
        },
        {
          id: "open-editor",
          label: "Open in Editor",
          icon: <Code2 className="h-3.5 w-3.5" />,
          disabled: !onOpenEditor,
          onSelect: () => onOpenEditor && runRepoAction(() => onOpenEditor(contextMenu.repo.id)),
        },
        {
          id: "reveal",
          label: "Reveal in Finder",
          icon: <FolderOpen className="h-3.5 w-3.5" />,
          disabled: !onRevealInFinder,
          onSelect: () =>
            onRevealInFinder && runRepoAction(() => onRevealInFinder(contextMenu.repo.id)),
        },
        {
          id: "edit-alias",
          label: "Edit Alias",
          icon: <Pencil className="h-3.5 w-3.5" />,
          dividerBefore: true,
          disabled: !onUpdateAlias,
          onSelect: () => {
            setEditingAliasId(contextMenu.repo.id);
            setAliasDraft(contextMenu.repo.alias ?? "");
          },
        },
        {
          id: "copy-path",
          label: "Copy Path",
          icon: <Copy className="h-3.5 w-3.5" />,
          onSelect: () => {
            navigator.clipboard?.writeText(contextMenu.repo.path);
            setFeedback({ type: "ok", text: "Copied repository path." });
          },
        },
        {
          id: "refresh",
          label: "Refresh Status",
          icon: <RefreshCw className="h-3.5 w-3.5" />,
          dividerBefore: true,
          onSelect: () => runRepoAction(() => onRefreshRepo(contextMenu.repo.id)),
        },
        {
          id: "remove",
          label: "Remove Repository",
          icon: <Trash2 className="h-3.5 w-3.5" />,
          danger: true,
          onSelect: () => setConfirmDeleteId(contextMenu.repo.id),
        },
      ]
    : [];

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
          {filteredRepos.map((repo) => {
            const displayName = getRepoDisplayName(repo);
            const hasAlias = Boolean(repo.alias?.trim());
            const isEditingAlias = editingAliasId === repo.id;

            return (
            <div
              key={repo.id}
              onContextMenu={(e) => {
                e.preventDefault();
                setContextMenu({ x: e.clientX, y: e.clientY, repo });
              }}
              className="flex flex-col gap-3 p-4 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {isEditingAlias ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSaveAlias(repo.id);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={aliasDraft}
                        onChange={(e) => setAliasDraft(e.target.value)}
                        placeholder={repo.name}
                        aria-label={`Alias for ${repo.name}`}
                        autoFocus
                        className="h-8 rounded-md border bg-background px-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-ring"
                      />
                      <button
                        type="submit"
                        aria-label="Save alias"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel alias edit"
                        onClick={() => setEditingAliasId(null)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border hover:bg-accent"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className="font-semibold">{displayName}</span>
                      {hasAlias && (
                        <span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground">
                          {repo.name}
                        </span>
                      )}
                      {onUpdateAlias && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAliasId(repo.id);
                            setAliasDraft(repo.alias ?? "");
                          }}
                          title="Edit repository alias"
                          aria-label={`Edit alias for ${repo.name}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                    </>
                  )}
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

              <div className="flex items-center gap-1.5 shrink-0">
                <label className="flex min-h-[44px] items-center gap-2 px-2 text-xs text-muted-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={repo.isEnabled}
                    onChange={(e) => onToggleEnabled(repo.id, e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  Enabled
                </label>

                {onOpenTerminal && (
                  <button
                    type="button"
                    onClick={() => runRepoAction(() => onOpenTerminal(repo.id))}
                    title="Open in Terminal"
                    aria-label={`Open ${displayName} in Terminal`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md border hover:bg-accent"
                  >
                    <Terminal className="h-4 w-4" />
                  </button>
                )}

                {onOpenEditor && (
                  <button
                    type="button"
                    onClick={() => runRepoAction(() => onOpenEditor(repo.id))}
                    title="Open in Editor"
                    aria-label={`Open ${displayName} in Editor`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md border hover:bg-accent"
                  >
                    <Code2 className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onRefreshRepo(repo.id)}
                  aria-label={`Refresh ${repo.name}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border hover:bg-accent"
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
                      className="min-h-[36px] rounded-md bg-destructive px-3 text-xs font-medium text-destructive-foreground"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[36px] rounded-md border px-3 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(repo.id)}
                    aria-label={`Remove ${repo.name}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md border text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}

      <ContextMenu
        open={Boolean(contextMenu)}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        title={contextMenu ? getRepoDisplayName(contextMenu.repo) : undefined}
        items={contextItems}
        onClose={() => setContextMenu(null)}
      />
    </div>
  );
}

function getErrorMessage(err: unknown): string {
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}
