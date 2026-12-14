import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  RefreshCw,
  Terminal,
} from "lucide-react";
import { ContextMenu, type ContextMenuItem } from "@/components/ui/ContextMenu";
import { getRepoDisplayName } from "@/components/ui/RepositoryCombobox";
import type {
  CommitQueryFilter,
  CommitRecord,
  Repository,
  RepositoryUncommittedStatus,
  ScanCommitsResult,
} from "@/types/repository";
import { useAppStore } from "@/stores/useAppStore";

type DatePreset =
  | "today"
  | "yesterday"
  | "last7"
  | "thisWeek"
  | "lastWeek"
  | "thisMonth"
  | "custom";

interface GitHistoryPageProps {
  repositories: Repository[];
  commits: CommitRecord[];
  authors: string[];
  uncommitted: RepositoryUncommittedStatus[];
  isLoadingCommits: boolean;
  isScanning: boolean;
  timezone: string;
  defaultDateMode: "author" | "committer";
  onFilterChange: (filter: CommitQueryFilter) => void;
  onScanHistory: (params: {
    repositoryIds?: string[];
    sinceIso?: string;
    untilIso?: string;
  }) => Promise<ScanCommitsResult>;
  onRefreshUncommitted: () => void;
  onOpenTerminal?: (repositoryId: string) => Promise<void>;
  onOpenEditor?: (repositoryId: string) => Promise<void>;
  onRevealInFinder?: (repositoryId: string) => Promise<void>;
  onOpenInWorkspace?: (repositoryId: string) => void;
}

function formatDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function resolvePresetRange(preset: DatePreset): { start: string; end: string } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  switch (preset) {
    case "today":
      return { start: formatDateInput(today), end: formatDateInput(today) };
    case "yesterday": {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      return { start: formatDateInput(y), end: formatDateInput(y) };
    }
    case "last7": {
      const s = new Date(today);
      s.setDate(s.getDate() - 6);
      return { start: formatDateInput(s), end: formatDateInput(today) };
    }
    case "thisWeek": {
      const dayOfWeek = today.getDay();
      const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const monday = new Date(today);
      monday.setDate(today.getDate() - diff);
      return { start: formatDateInput(monday), end: formatDateInput(today) };
    }
    case "lastWeek": {
      const dayOfWeek = today.getDay();
      const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const thisMonday = new Date(today);
      thisMonday.setDate(today.getDate() - diff);
      const lastMonday = new Date(thisMonday);
      lastMonday.setDate(thisMonday.getDate() - 7);
      const lastSunday = new Date(thisMonday);
      lastSunday.setDate(thisMonday.getDate() - 1);
      return { start: formatDateInput(lastMonday), end: formatDateInput(lastSunday) };
    }
    case "thisMonth": {
      const first = new Date(today.getFullYear(), today.getMonth(), 1);
      return { start: formatDateInput(first), end: formatDateInput(today) };
    }
    case "custom":
      return { start: formatDateInput(today), end: formatDateInput(today) };
  }
}

function timezoneOffsetFor(tz: string): string {
  if (tz === "Asia/Makassar" || tz === "Asia/Singapore") return "+08:00";
  if (tz === "Asia/Jakarta") return "+07:00";
  if (tz === "Asia/Jayapura") return "+09:00";
  return "Z";
}

export function GitHistoryPage({
  repositories,
  commits,
  authors,
  uncommitted,
  isLoadingCommits,
  isScanning,
  timezone,
  defaultDateMode,
  onFilterChange,
  onScanHistory,
  onRefreshUncommitted,
  onOpenTerminal,
  onOpenEditor,
  onRevealInFinder,
  onOpenInWorkspace,
}: GitHistoryPageProps) {
  const searchQuery = useAppStore((s) => s.searchQuery);
  const initialRange = useMemo(() => resolvePresetRange("last7"), []);

  const [preset, setPreset] = useState<DatePreset>("last7");
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const [selectedRepoId, setSelectedRepoId] = useState<string>("all");
  const [authorQuery, setAuthorQuery] = useState<string>("");
  const [dateMode, setDateMode] = useState<"author" | "committer">(defaultDateMode);
  const [includeMerges, setIncludeMerges] = useState<boolean>(true);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    commit: CommitRecord;
  } | null>(null);

  const repoDisplayById = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of repositories) {
      map.set(r.id, getRepoDisplayName(r));
    }
    return map;
  }, [repositories]);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);

  const offset = timezoneOffsetFor(timezone);

  const buildFilter = (
    nextStart = startDate,
    nextEnd = endDate,
    nextRepo = selectedRepoId,
    nextAuthor = authorQuery,
    nextMode = dateMode,
    nextMerges = includeMerges,
  ): CommitQueryFilter => ({
    repositoryIds: nextRepo === "all" ? undefined : [nextRepo],
    authorQuery: nextAuthor.trim() || undefined,
    startDate: nextStart ? `${nextStart}T00:00:00${offset}` : undefined,
    endDate: nextEnd ? `${nextEnd}T23:59:59${offset}` : undefined,
    dateMode: nextMode,
    includeMerges: nextMerges,
    limit: 300,
  });

  const handlePresetChange = (nextPreset: DatePreset) => {
    setPreset(nextPreset);
    if (nextPreset !== "custom") {
      const range = resolvePresetRange(nextPreset);
      setStartDate(range.start);
      setEndDate(range.end);
      onFilterChange(buildFilter(range.start, range.end));
    }
  };

  const handleScan = async () => {
    setScanFeedback(null);
    const result = await onScanHistory({
      repositoryIds: selectedRepoId === "all" ? undefined : [selectedRepoId],
      sinceIso: startDate ? `${startDate}T00:00:00${offset}` : undefined,
      untilIso: endDate ? `${endDate}T23:59:59${offset}` : undefined,
    });
    const failedNote =
      result.failedRepositories.length > 0
        ? ` Failed: ${result.failedRepositories.join(", ")}.`
        : "";
    setScanFeedback(
      `Scanned ${result.repositoriesScanned} repositories, indexed ${result.commitsIndexed} new commits.${failedNote}`,
    );
  };

  const visibleCommits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return commits;
    return commits.filter(
      (c) =>
        c.message.toLowerCase().includes(q) ||
        c.repositoryName.toLowerCase().includes(q) ||
        c.shortHash.toLowerCase().includes(q) ||
        c.authorName.toLowerCase().includes(q),
    );
  }, [commits, searchQuery]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const dirtyRepos = uncommitted.filter((u) => u.files.length > 0 || u.error);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Git Activity Analyzer</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Inspect local commit history and uncommitted working tree changes ({timezone}).
          </p>
        </div>

        <button
          type="button"
          onClick={handleScan}
          disabled={isScanning}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          <GitCommitHorizontal className="h-4 w-4" />
          {isScanning ? "Scanning Git History..." : "Scan Git History"}
        </button>
      </div>

      {scanFeedback && (
        <div className="rounded-md border bg-card px-4 py-3 text-sm">
          {scanFeedback}
        </div>
      )}

      {/* Filter bar */}
      <section className="rounded-md border bg-card p-4 space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["today", "Today"],
              ["yesterday", "Yesterday"],
              ["last7", "Last 7 days"],
              ["thisWeek", "This week"],
              ["lastWeek", "Last week"],
              ["thisMonth", "This month"],
              ["custom", "Custom"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => handlePresetChange(key)}
              className={`min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors ${
                preset === key
                  ? "bg-foreground text-background"
                  : "border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="block text-xs text-muted-foreground mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPreset("custom");
                setStartDate(e.target.value);
                onFilterChange(buildFilter(e.target.value, endDate));
              }}
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-muted-foreground mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPreset("custom");
                setEndDate(e.target.value);
                onFilterChange(buildFilter(startDate, e.target.value));
              }}
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-muted-foreground mb-1">Repository</label>
            <select
              value={selectedRepoId}
              onChange={(e) => {
                setSelectedRepoId(e.target.value);
                onFilterChange(buildFilter(startDate, endDate, e.target.value));
              }}
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            >
              <option value="all">All Enabled Repositories</option>
              {repositories.map((repo) => (
                <option key={repo.id} value={repo.id}>
                  {repo.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-muted-foreground mb-1">Author</label>
            <input
              type="text"
              list="known-authors"
              value={authorQuery}
              onChange={(e) => {
                setAuthorQuery(e.target.value);
                onFilterChange(
                  buildFilter(startDate, endDate, selectedRepoId, e.target.value),
                );
              }}
              placeholder="Name or email..."
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            />
            <datalist id="known-authors">
              {authors.map((a) => (
                <option key={a} value={a.split(" <")[0]} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs text-muted-foreground mb-1">Date Basis</label>
            <select
              value={dateMode}
              onChange={(e) => {
                const mode = e.target.value as "author" | "committer";
                setDateMode(mode);
                onFilterChange(
                  buildFilter(startDate, endDate, selectedRepoId, authorQuery, mode),
                );
              }}
              className="h-10 w-full rounded-md border bg-background px-2.5 text-sm"
            >
              <option value="author">Author Date</option>
              <option value="committer">Committer Date</option>
            </select>
          </div>
        </div>

        <label className="inline-flex min-h-[36px] items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeMerges}
            onChange={(e) => {
              setIncludeMerges(e.target.checked);
              onFilterChange(
                buildFilter(
                  startDate,
                  endDate,
                  selectedRepoId,
                  authorQuery,
                  dateMode,
                  e.target.checked,
                ),
              );
            }}
            className="h-4 w-4 rounded border-input accent-primary"
          />
          Include merge commits
        </label>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Commit Timeline */}
        <section className="lg:col-span-8 rounded-md border bg-card">
          <div className="flex items-center justify-between border-b px-5 py-3.5">
            <h2 className="text-sm font-semibold">
              Commit Timeline ({visibleCommits.length})
            </h2>
          </div>

          {isLoadingCommits ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Loading commits...
            </div>
          ) : visibleCommits.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No commits found for this period. Click Scan Git History to index commits from your enabled repositories.
            </div>
          ) : (
            <div className="divide-y">
              {visibleCommits.map((commit) => {
                const expanded = Boolean(expandedIds[commit.id]);
                const subject = commit.message.split("\n")[0];
                return (
                  <div
                    key={commit.id}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({ x: e.clientX, y: e.clientY, commit });
                    }}
                    className="p-4 space-y-2 transition-colors hover:bg-muted/25"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => toggleExpand(commit.id)}
                        className="flex min-h-[36px] items-start gap-2 text-left flex-1 min-w-0"
                      >
                        {expanded ? (
                          <ChevronDown className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs text-primary">
                              {commit.shortHash}
                            </span>
                            <span className="text-sm font-medium break-words">
                              {subject}
                            </span>
                            {commit.isMerge && (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                merge
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            <span className="font-medium text-foreground/80">
                              {repoDisplayById.get(commit.repositoryId) ?? commit.repositoryName}
                            </span>
                            {commit.branchName && (
                              <span className="font-mono">{commit.branchName}</span>
                            )}
                            <span>{commit.authorName}</span>
                            <span>
                              {new Date(
                                dateMode === "committer"
                                  ? commit.committerDate
                                  : commit.authorDate,
                              ).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </button>

                      <span className="font-mono text-xs text-muted-foreground shrink-0 pt-1">
                        +{commit.insertions} / -{commit.deletions}
                      </span>
                    </div>

                    {expanded && (
                      <div className="ml-6 rounded border bg-background p-3 space-y-2">
                        <div className="text-xs font-medium text-muted-foreground">
                          Changed files ({commit.files.length})
                        </div>
                        {commit.files.length === 0 ? (
                          <div className="text-xs text-muted-foreground">
                            No file statistics recorded.
                          </div>
                        ) : (
                          <ul className="space-y-1 font-mono text-xs">
                            {commit.files.map((file) => (
                              <li
                                key={file.id}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="truncate">{file.filePath}</span>
                                <span className="text-muted-foreground shrink-0">
                                  {file.isBinary
                                    ? "binary"
                                    : `+${file.insertions} / -${file.deletions}`}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Uncommitted Working Tree (separate & read-only) */}
        <aside className="lg:col-span-4 rounded-md border bg-card h-fit">
          <div className="flex items-center justify-between border-b px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold">Uncommitted Activity</h2>
              <p className="text-[11px] text-muted-foreground">
                Excluded from reports unless selected later.
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshUncommitted}
              aria-label="Refresh uncommitted status"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border hover:bg-accent"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="divide-y">
            {dirtyRepos.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-muted-foreground">
                All enabled repositories have clean working trees.
              </div>
            ) : (
              dirtyRepos.map((repo) => (
                <div key={repo.repositoryId} className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{repo.repositoryName}</span>
                    <span className="text-xs text-muted-foreground">
                      {repo.files.length} files
                    </span>
                  </div>
                  {repo.error ? (
                    <div className="text-xs text-destructive">{repo.error}</div>
                  ) : (
                    <ul className="space-y-1 font-mono text-xs">
                      {repo.files.slice(0, 12).map((f) => (
                        <li
                          key={`${repo.repositoryId}-${f.filePath}`}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate">{f.filePath}</span>
                          <span className="text-muted-foreground shrink-0">
                            {f.category}
                          </span>
                        </li>
                      ))}
                      {repo.files.length > 12 && (
                        <li className="text-muted-foreground">
                          +{repo.files.length - 12} more files
                        </li>
                      )}
                    </ul>
                  )}
                </div>
              ))
            )}
          </div>
        </aside>
      </div>

      <ContextMenu
        open={Boolean(contextMenu)}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        title={
          contextMenu
            ? `${contextMenu.commit.shortHash} - ${repoDisplayById.get(contextMenu.commit.repositoryId) ?? contextMenu.commit.repositoryName}`
            : undefined
        }
        items={
          contextMenu
            ? ([
                {
                  id: "open-terminal",
                  label: "Open Repo in Terminal",
                  icon: <Terminal className="h-3.5 w-3.5" />,
                  disabled: !onOpenTerminal,
                  onSelect: () => void onOpenTerminal?.(contextMenu.commit.repositoryId),
                },
                {
                  id: "open-editor",
                  label: "Open Repo in Editor",
                  icon: <Code2 className="h-3.5 w-3.5" />,
                  disabled: !onOpenEditor,
                  onSelect: () => void onOpenEditor?.(contextMenu.commit.repositoryId),
                },
                {
                  id: "open-workspace",
                  label: "Open Repo in Git Workspace",
                  icon: <GitBranch className="h-3.5 w-3.5" />,
                  disabled: !onOpenInWorkspace,
                  onSelect: () => onOpenInWorkspace?.(contextMenu.commit.repositoryId),
                },
                {
                  id: "reveal",
                  label: "Reveal in Finder",
                  icon: <FolderOpen className="h-3.5 w-3.5" />,
                  disabled: !onRevealInFinder,
                  onSelect: () => void onRevealInFinder?.(contextMenu.commit.repositoryId),
                },
                {
                  id: "copy-hash",
                  label: "Copy Full Commit Hash",
                  icon: <Copy className="h-3.5 w-3.5" />,
                  hint: contextMenu.commit.shortHash,
                  dividerBefore: true,
                  onSelect: () => navigator.clipboard?.writeText(contextMenu.commit.commitHash),
                },
                {
                  id: "copy-message",
                  label: "Copy Commit Message",
                  icon: <Copy className="h-3.5 w-3.5" />,
                  onSelect: () => navigator.clipboard?.writeText(contextMenu.commit.message),
                },
              ] as ContextMenuItem[])
            : []
        }
        onClose={() => setContextMenu(null)}
      />
    </div>
  );
}
