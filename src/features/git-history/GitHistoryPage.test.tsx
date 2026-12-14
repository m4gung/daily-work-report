import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GitHistoryPage } from "./GitHistoryPage";

describe("GitHistoryPage", () => {
  it("renders commits, expands changed files, and displays uncommitted activity separately", () => {
    render(
      <GitHistoryPage
        repositories={[]}
        authors={[]}
        isLoadingCommits={false}
        isScanning={false}
        timezone="Asia/Makassar"
        defaultDateMode="author"
        onFilterChange={vi.fn()}
        onScanHistory={vi.fn()}
        onRefreshUncommitted={vi.fn()}
        commits={[
          {
            id: "c1",
            repositoryId: "r1",
            repositoryName: "devreport",
            commitHash: "1234567890",
            shortHash: "1234567",
            message: "feat: add git analyzer",
            authorName: "Agung",
            authorEmail: "agung@example.com",
            authorDate: "2026-12-13T10:00:00+08:00",
            committerDate: "2026-12-13T10:00:00+08:00",
            branchName: "main",
            parentHashes: [],
            isMerge: false,
            insertions: 10,
            deletions: 2,
            files: [
              {
                id: "f1",
                commitId: "c1",
                filePath: "src-tauri/src/git/analyzer.rs",
                changeStatus: "modified",
                insertions: 10,
                deletions: 2,
                isBinary: false,
              },
            ],
          },
        ]}
        uncommitted={[
          {
            repositoryId: "r1",
            repositoryName: "devreport",
            repositoryPath: "/tmp/devreport",
            files: [
              {
                filePath: "README.md",
                indexStatus: " ",
                worktreeStatus: "M",
                category: "modified",
              },
            ],
            error: null,
          },
        ]}
      />,
    );

    expect(screen.getByText("feat: add git analyzer")).toBeInTheDocument();
    expect(screen.getByText("README.md")).toBeInTheDocument();

    fireEvent.click(screen.getByText("feat: add git analyzer"));
    expect(screen.getByText("src-tauri/src/git/analyzer.rs")).toBeInTheDocument();
  });
});
