import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GitWorkspacePage } from "./GitWorkspacePage";

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
}));

const sampleRepo = {
  id: "r1",
  name: "devreport",
  path: "/tmp/devreport",
  currentBranch: "main",
  isDetachedHead: false,
  isWorktree: false,
  remoteCount: 1,
  lastCommitHash: null,
  lastCommitMessage: null,
  lastCommitDate: null,
  healthStatus: "healthy",
  statusMessage: null,
  isEnabled: true,
  lastScannedAt: null,
  createdAt: "2026-12-13T10:00:00Z",
  updatedAt: "2026-12-13T10:00:00Z",
};

const sampleCommit = {
  commitHash: "1111222233334444",
  shortHash: "1111222",
  parentHashes: [],
  authorName: "Agung",
  authorEmail: "agung@example.com",
  authorDate: "2026-12-13T10:00:00+08:00",
  committerName: "Agung",
  committerEmail: "agung@example.com",
  committerDate: "2026-12-13T10:00:00+08:00",
  refs: ["HEAD -> main"],
  subject: "feat: add repository graph",
  body: "",
  isMerge: false,
};

describe("GitWorkspacePage", () => {
  it("renders commit graph, inspects commit files, and opens file diff on click", async () => {
    const onLoadCommitFileDiff = vi
      .fn()
      .mockResolvedValue("+export function CommitGraphView() {}");

    render(
      <GitWorkspacePage
        repositories={[sampleRepo]}
        onCloneRepo={vi.fn()}
        onLoadStatus={vi.fn().mockResolvedValue({
          branch: "main",
          files: [],
          branches: [],
          stashes: [],
          remotes: ["origin"],
        })}
        onLoadGraph={vi.fn().mockResolvedValue([sampleCommit])}
        onLoadCommitDetails={vi.fn().mockResolvedValue({
          commit: sampleCommit,
          files: [
            {
              filePath: "src/CommitGraphView.tsx",
              changeStatus: "A",
              insertions: 120,
              deletions: 0,
              isBinary: false,
            },
          ],
        })}
        onLoadCommitFileDiff={onLoadCommitFileDiff}
        onLoadDiff={vi.fn()}
        onStageFiles={vi.fn()}
        onUnstageFiles={vi.fn()}
        onDiscardFile={vi.fn()}
        onCommit={vi.fn()}
        onCreateBranch={vi.fn()}
        onCheckoutBranch={vi.fn()}
        onDeleteBranch={vi.fn()}
        onSyncRemote={vi.fn()}
        onManageStash={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("src/CommitGraphView.tsx")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("src/CommitGraphView.tsx"));
    await waitFor(() => {
      expect(onLoadCommitFileDiff).toHaveBeenCalledWith(
        "r1",
        "1111222233334444",
        "src/CommitGraphView.tsx",
      );
      expect(
        screen.getByText("+export function CommitGraphView() {}"),
      ).toBeInTheDocument();
    });
  });

  it("requires confirmation before discarding file changes in Changes tab", async () => {
    const onDiscardFile = vi.fn().mockResolvedValue(undefined);

    render(
      <GitWorkspacePage
        repositories={[sampleRepo]}
        onCloneRepo={vi.fn()}
        onLoadStatus={vi.fn().mockResolvedValue({
          branch: "main",
          files: [
            {
              filePath: "src/main.rs",
              indexStatus: " ",
              worktreeStatus: "M",
              category: "modified",
            },
          ],
          branches: [],
          stashes: [],
          remotes: ["origin"],
        })}
        onLoadGraph={vi.fn().mockResolvedValue([])}
        onLoadCommitDetails={vi.fn()}
        onLoadCommitFileDiff={vi.fn()}
        onLoadDiff={vi.fn().mockResolvedValue("+fn main() {}")}
        onStageFiles={vi.fn()}
        onUnstageFiles={vi.fn()}
        onDiscardFile={onDiscardFile}
        onCommit={vi.fn()}
        onCreateBranch={vi.fn()}
        onCheckoutBranch={vi.fn()}
        onDeleteBranch={vi.fn()}
        onSyncRemote={vi.fn()}
        onManageStash={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Changes (1)" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Changes (1)" }));
    expect(screen.getByText("src/main.rs")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Discard src/main.rs" }));
    expect(screen.getByText("Confirm Discard Changes")).toBeInTheDocument();
    expect(onDiscardFile).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Discard File" }));
    await waitFor(() => {
      expect(onDiscardFile).toHaveBeenCalledWith("r1", "src/main.rs", false, true);
    });
  });
});
