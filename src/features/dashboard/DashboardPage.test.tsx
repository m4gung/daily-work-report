import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DashboardPage } from "./DashboardPage";

describe("DashboardPage", () => {
  it("renders real commits and recent scans", () => {
    render(
      <DashboardPage
        isLoading={false}
        isRefreshing={false}
        isScanningCommits={false}
        onRefreshAll={vi.fn()}
        onScanCommits={vi.fn()}
        gitStatus={{ available: true, version: "git version 2.50.1", error: null }}
        summary={{
          totalRepositories: 3,
          enabledRepositories: 2,
          healthyRepositories: 3,
          unavailableRepositories: 0,
          totalCommitsStored: 12,
          recentScans: [
            {
              id: "scan-1",
              repositoryId: "repo-1",
              repositoryName: "daily-work-report",
              status: "success",
              commitsFound: 4,
              errorMessage: null,
              startedAt: "2026-12-13T10:00:00Z",
            },
          ],
          recentCommits: [
            {
              id: "c-1",
              repositoryId: "repo-1",
              repositoryName: "daily-work-report",
              commitHash: "abcdef123456",
              shortHash: "abcdef1",
              message: "feat: implement git log scanner",
              authorName: "Dev",
              authorEmail: "dev@example.com",
              authorDate: "2026-12-13T09:50:00Z",
              committerDate: "2026-12-13T09:50:00Z",
              branchName: "main",
              parentHashes: [],
              isMerge: false,
              insertions: 42,
              deletions: 5,
              files: [],
            },
          ],
        }}
      />,
    );

    expect(screen.getByText("Workspace Ledger")).toBeInTheDocument();
    expect(screen.getByText("feat: implement git log scanner")).toBeInTheDocument();
    expect(screen.getByText("abcdef1")).toBeInTheDocument();
  });

  it("triggers refresh and scan callbacks", () => {
    const onRefreshAll = vi.fn();
    const onScanCommits = vi.fn();
    render(
      <DashboardPage
        isLoading={false}
        isRefreshing={false}
        isScanningCommits={false}
        onRefreshAll={onRefreshAll}
        onScanCommits={onScanCommits}
        summary={{
          totalRepositories: 1,
          enabledRepositories: 1,
          healthyRepositories: 1,
          unavailableRepositories: 0,
          totalCommitsStored: 0,
          recentScans: [],
          recentCommits: [],
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /refresh repos/i }));
    expect(onRefreshAll).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /scan recent commits/i }));
    expect(onScanCommits).toHaveBeenCalledTimes(1);
  });
});
