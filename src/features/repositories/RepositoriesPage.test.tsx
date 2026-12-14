import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RepositoriesPage } from "./RepositoriesPage";
import type { Repository } from "@/types/repository";

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
}));

const sampleRepos: Repository[] = [
  {
    id: "1",
    name: "alpha-api",
    path: "/Users/dev/alpha-api",
    currentBranch: "main",
    isDetachedHead: false,
    isWorktree: false,
    remoteCount: 1,
    lastCommitHash: "abc123",
    lastCommitMessage: "feat: add endpoint",
    lastCommitDate: "2026-12-13T09:00:00Z",
    healthStatus: "healthy",
    statusMessage: null,
    isEnabled: true,
    lastScannedAt: "2026-12-13T09:05:00Z",
    createdAt: "2026-12-13T09:00:00Z",
    updatedAt: "2026-12-13T09:05:00Z",
  },
  {
    id: "2",
    name: "legacy-web",
    path: "/Users/dev/legacy-web",
    currentBranch: "develop",
    isDetachedHead: false,
    isWorktree: false,
    remoteCount: 0,
    lastCommitHash: null,
    lastCommitMessage: null,
    lastCommitDate: null,
    healthStatus: "unavailable",
    statusMessage: "Directory missing",
    isEnabled: false,
    lastScannedAt: "2026-12-13T09:05:00Z",
    createdAt: "2026-12-13T09:00:00Z",
    updatedAt: "2026-12-13T09:05:00Z",
  },
];

describe("RepositoriesPage", () => {
  it("filters repositories by status tab", () => {
    render(
      <RepositoriesPage
        repositories={sampleRepos}
        isLoading={false}
        onRegisterRepo={vi.fn()}
        onDiscoverRepos={vi.fn()}
        onRefreshRepo={vi.fn()}
        onToggleEnabled={vi.fn()}
        onRemoveRepo={vi.fn()}
      />,
    );

    expect(screen.getByText("alpha-api")).toBeInTheDocument();
    expect(screen.getByText("legacy-web")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "issues" }));
    expect(screen.queryByText("alpha-api")).not.toBeInTheDocument();
    expect(screen.getByText("legacy-web")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "enabled" }));
    expect(screen.getByText("alpha-api")).toBeInTheDocument();
    expect(screen.queryByText("legacy-web")).not.toBeInTheDocument();
  });
});
