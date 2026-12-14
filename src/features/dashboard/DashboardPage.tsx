import { FolderPlus, GitCommitHorizontal, RefreshCw } from "lucide-react";
import type { DashboardSummary, GitEnvironmentStatus } from "@/types/repository";
import { useAppStore } from "@/stores/useAppStore";

interface DashboardPageProps {
  summary?: DashboardSummary;
  gitStatus?: GitEnvironmentStatus;
  isLoading: boolean;
  onRefreshAll: () => void;
  onScanCommits: () => void;
  isRefreshing: boolean;
  isScanningCommits: boolean;
}

export function DashboardPage({
  summary,
  gitStatus,
  isLoading,
  onRefreshAll,
  onScanCommits,
  isRefreshing,
  isScanningCommits,
}: DashboardPageProps) {
  const setActiveSection = useAppStore((s) => s.setActiveSection);

  const total = summary?.totalRepositories ?? 0;
  const enabled = summary?.enabledRepositories ?? 0;
  const issues = summary?.unavailableRepositories ?? 0;
  const indexedCommits = summary?.totalCommitsStored ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Workspace Ledger</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track registered repositories and recent local commit activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefreshAll}
            disabled={isRefreshing}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md border bg-card px-3.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh Repos
          </button>
          <button
            type="button"
            onClick={onScanCommits}
            disabled={isScanningCommits || enabled === 0}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            <GitCommitHorizontal className="h-4 w-4" />
            {isScanningCommits ? "Scanning..." : "Scan Recent Commits"}
          </button>
        </div>
      </div>

      {gitStatus && !gitStatus.available && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          Git executable was not detected on this system. Install Git and restart DevReport to scan local repositories.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Primary column: actual commit evidence */}
        <section className="lg:col-span-7 rounded-md border bg-card">
          <div className="flex items-center justify-between border-b px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold">Recent Indexed Commits</h2>
              <p className="text-xs text-muted-foreground">
                {isLoading
                  ? "Loading..."
                  : `${indexedCommits} total commits indexed locally`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection("git-history")}
              className="min-h-[36px] rounded px-2.5 text-xs font-medium text-primary hover:bg-accent"
            >
              Open Git History
            </button>
          </div>

          <div className="divide-y">
            {!summary || summary.recentCommits.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-muted-foreground">
                No commits indexed yet. Register a repository and click Scan Recent Commits.
              </div>
            ) : (
              summary.recentCommits.map((commit) => (
                <div key={commit.id} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-xs text-primary shrink-0">
                        {commit.shortHash}
                      </span>
                      <span className="truncate text-sm font-medium">
                        {commit.message.split("\n")[0]}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-muted-foreground shrink-0">
                      +{commit.insertions} / -{commit.deletions}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground/80">
                      {commit.repositoryName}
                    </span>
                    <span>{commit.authorName}</span>
                    <span>{new Date(commit.authorDate).toLocaleString()}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Secondary column: repository health & scan log */}
        <aside className="lg:col-span-5 space-y-6">
          <div className="rounded-md border bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Repository Health</h2>
              <button
                type="button"
                onClick={() => setActiveSection("repositories")}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded px-2.5 text-xs font-medium text-primary hover:bg-accent"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Manage
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-3 gap-3 border-t pt-4">
              <div>
                <dt className="text-xs text-muted-foreground">Registered</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">
                  {isLoading ? "0" : total}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Enabled</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">
                  {isLoading ? "0" : enabled}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Issues</dt>
                <dd
                  className={`mt-1 text-xl font-semibold tabular-nums ${
                    issues > 0 ? "text-destructive" : ""
                  }`}
                >
                  {isLoading ? "0" : issues}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-md border bg-card">
            <div className="border-b px-5 py-3.5">
              <h2 className="text-sm font-semibold">Recent Scans</h2>
            </div>
            <div className="divide-y">
              {!summary || summary.recentScans.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-muted-foreground">
                  No repository scans recorded yet.
                </div>
              ) : (
                summary.recentScans.slice(0, 6).map((scan) => (
                  <div
                    key={scan.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{scan.repositoryName}</div>
                      {scan.errorMessage ? (
                        <div className="text-xs text-destructive truncate">
                          {scan.errorMessage}
                        </div>
                      ) : (
                        <div className="text-xs text-muted-foreground">
                          {scan.commitsFound > 0
                            ? `${scan.commitsFound} new commits`
                            : "Metadata checked"}
                        </div>
                      )}
                    </div>
                    <span
                      className={`shrink-0 text-xs font-medium ${
                        scan.status === "success"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-destructive"
                      }`}
                    >
                      {scan.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
