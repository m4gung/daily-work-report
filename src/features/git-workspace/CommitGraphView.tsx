import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  FileCode2,
  GitBranchPlus,
  GitCommitHorizontal,
  GitMerge,
  Search,
  Terminal,
} from "lucide-react";
import { ContextMenu, type ContextMenuItem } from "@/components/ui/ContextMenu";
import type { GitCommitDetails, GitGraphCommit } from "@/types/repository";

interface CommitGraphViewProps {
  repositoryId: string;
  commits: GitGraphCommit[];
  isLoading: boolean;
  onSearch: (query: string) => void;
  onLoadCommitDetails: (
    repositoryId: string,
    commitHash: string,
  ) => Promise<GitCommitDetails>;
  onLoadCommitFileDiff: (
    repositoryId: string,
    commitHash: string,
    filePath: string,
  ) => Promise<string>;
  onOpenTerminal?: () => void;
  onOpenEditor?: () => void;
  onOpenFileInEditor?: (filePath: string) => void;
  onCreateBranchFromCommit?: (shortHash: string) => void;
}

const LANE_COLORS = [
  "#E06D44",
  "#2E8B57",
  "#3B82F6",
  "#D97706",
  "#8B5CF6",
  "#0D9488",
];

const ROW_HEIGHT = 44;
const LANE_WIDTH = 16;
const LEFT_PAD = 14;

interface PositionedCommit {
  commit: GitGraphCommit;
  row: number;
  lane: number;
  color: string;
}

interface GraphEdge {
  fromRow: number;
  fromLane: number;
  toRow: number;
  toLane: number;
  color: string;
}

function computeGraphLayout(commits: GitGraphCommit[]): {
  nodes: PositionedCommit[];
  edges: GraphEdge[];
  maxLanes: number;
} {
  const activeLanes: Array<string | null> = [];
  const rowByHash = new Map<string, number>();
  const laneByHash = new Map<string, number>();

  commits.forEach((c, idx) => rowByHash.set(c.commitHash, idx));

  const nodes: PositionedCommit[] = [];
  let maxLanes = 1;

  for (let row = 0; row < commits.length; row++) {
    const commit = commits[row];
    let lane = activeLanes.indexOf(commit.commitHash);
    if (lane === -1) {
      lane = activeLanes.indexOf(null);
      if (lane === -1) {
        lane = activeLanes.length;
        activeLanes.push(commit.commitHash);
      } else {
        activeLanes[lane] = commit.commitHash;
      }
    }

    laneByHash.set(commit.commitHash, lane);
    maxLanes = Math.max(maxLanes, activeLanes.length);

    // Replace current commit slot with its first parent; allocate extra lanes for merge parents.
    const [firstParent, ...extraParents] = commit.parentHashes;
    activeLanes[lane] = firstParent ?? null;

    for (const parent of extraParents) {
      if (!activeLanes.includes(parent)) {
        const emptyIdx = activeLanes.indexOf(null);
        if (emptyIdx === -1) {
          activeLanes.push(parent);
        } else {
          activeLanes[emptyIdx] = parent;
        }
      }
    }

    // Collapse duplicate lane pointers to the same parent hash.
    for (let i = 0; i < activeLanes.length; i++) {
      const h = activeLanes[i];
      if (h && activeLanes.indexOf(h) !== i) {
        activeLanes[i] = null;
      }
    }

    nodes.push({
      commit,
      row,
      lane,
      color: LANE_COLORS[lane % LANE_COLORS.length],
    });
  }

  const edges: GraphEdge[] = [];
  for (const node of nodes) {
    for (const parentHash of node.commit.parentHashes) {
      const toRow = rowByHash.get(parentHash);
      const toLane = laneByHash.get(parentHash);
      if (toRow !== undefined && toLane !== undefined) {
        edges.push({
          fromRow: node.row,
          fromLane: node.lane,
          toRow,
          toLane,
          color: LANE_COLORS[toLane % LANE_COLORS.length],
        });
      }
    }
  }

  return { nodes, edges, maxLanes: Math.min(maxLanes, 8) };
}

export function CommitGraphView({
  repositoryId,
  commits,
  isLoading,
  onSearch,
  onLoadCommitDetails,
  onLoadCommitFileDiff,
  onOpenTerminal,
  onOpenEditor,
  onOpenFileInEditor,
  onCreateBranchFromCommit,
}: CommitGraphViewProps) {
  const [searchInput, setSearchInput] = useState("");
  const [selectedHash, setSelectedHash] = useState<string | null>(null);
  const [details, setDetails] = useState<GitCommitDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [fileDiff, setFileDiff] = useState<string>("");
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    commit: GitGraphCommit;
  } | null>(null);

  const layout = useMemo(() => computeGraphLayout(commits), [commits]);
  const svgWidth = Math.max(48, LEFT_PAD * 2 + layout.maxLanes * LANE_WIDTH);
  const svgHeight = Math.max(ROW_HEIGHT, commits.length * ROW_HEIGHT);

  const selectCommit = async (hash: string) => {
    setSelectedHash(hash);
    setSelectedFilePath(null);
    setFileDiff("");
    setLoadingDetails(true);
    try {
      const data = await onLoadCommitDetails(repositoryId, hash);
      setDetails(data);
    } finally {
      setLoadingDetails(false);
    }
  };

  useEffect(() => {
    setSelectedHash(null);
    setDetails(null);
    setSelectedFilePath(null);
    setFileDiff("");
    if (commits.length > 0) {
      void selectCommit(commits[0].commitHash);
    }
  }, [repositoryId, commits.length > 0 ? commits[0].commitHash : ""]);

  const handleOpenFileDiff = async (filePath: string) => {
    if (!selectedHash) return;
    setSelectedFilePath(filePath);
    setLoadingDiff(true);
    try {
      const diff = await onLoadCommitFileDiff(repositoryId, selectedHash, filePath);
      setFileDiff(diff || "No textual diff available for this file.");
    } finally {
      setLoadingDiff(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSearch(searchInput);
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search commit messages in graph..."
            className="h-10 w-full rounded-md border bg-card pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <button
          type="submit"
          className="min-h-[40px] rounded-md border bg-card px-3.5 text-xs font-medium hover:bg-accent"
        >
          Filter Graph
        </button>
      </form>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Visual Commit Graph */}
        <section className="lg:col-span-7 rounded-md border bg-card overflow-hidden">
          <div className="border-b px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
            <span>Repository Commit Graph ({commits.length})</span>
            <span className="text-muted-foreground font-normal">
              Click any commit to inspect details & changed files
            </span>
          </div>

          {isLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Loading commit graph...
            </div>
          ) : commits.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No commits found in this repository.
            </div>
          ) : (
            <div className="relative max-h-[600px] overflow-y-auto overflow-x-auto">
              <div className="relative min-w-[540px]" style={{ height: svgHeight }}>
                {/* SVG Graph Rails */}
                <svg
                  width={svgWidth}
                  height={svgHeight}
                  className="pointer-events-none absolute left-0 top-0"
                >
                  {layout.edges.map((edge, idx) => {
                    const x1 = LEFT_PAD + edge.fromLane * LANE_WIDTH;
                    const y1 = edge.fromRow * ROW_HEIGHT + ROW_HEIGHT / 2;
                    const x2 = LEFT_PAD + edge.toLane * LANE_WIDTH;
                    const y2 = edge.toRow * ROW_HEIGHT + ROW_HEIGHT / 2;
                    const midY = (y1 + y2) / 2;
                    const d =
                      x1 === x2
                        ? `M ${x1} ${y1} L ${x2} ${y2}`
                        : `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
                    return (
                      <path
                        key={idx}
                        d={d}
                        fill="none"
                        stroke={edge.color}
                        strokeWidth={2}
                        strokeOpacity={0.85}
                      />
                    );
                  })}

                  {layout.nodes.map((node) => {
                    const cx = LEFT_PAD + node.lane * LANE_WIDTH;
                    const cy = node.row * ROW_HEIGHT + ROW_HEIGHT / 2;
                    const isSelected = selectedHash === node.commit.commitHash;
                    return (
                      <g key={node.commit.commitHash}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isSelected ? 6 : 4.5}
                          fill={isSelected ? "#FAF9F6" : node.color}
                          stroke={node.color}
                          strokeWidth={isSelected ? 2.5 : 2}
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* Clickable Commit Rows */}
                {layout.nodes.map((node) => {
                  const c = node.commit;
                  const isSelected = selectedHash === c.commitHash;
                  return (
                    <button
                      key={c.commitHash}
                      type="button"
                      onClick={() => selectCommit(c.commitHash)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({ x: e.clientX, y: e.clientY, commit: c });
                      }}
                      style={{
                        height: ROW_HEIGHT,
                        paddingLeft: svgWidth + 8,
                      }}
                      className={`flex w-full items-center justify-between gap-2 border-b pr-3 text-left text-xs transition-colors ${
                        isSelected
                          ? "bg-primary/10 text-foreground"
                          : "hover:bg-accent/60"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {c.refs.slice(0, 3).map((refName) => {
                          const isHead = refName.startsWith("HEAD");
                          const isTag = refName.startsWith("tag:");
                          return (
                            <span
                              key={refName}
                              className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                                isHead
                                  ? "bg-primary text-primary-foreground"
                                  : isTag
                                    ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                                    : "bg-muted text-foreground"
                              }`}
                            >
                              {refName.replace("HEAD -> ", "")}
                            </span>
                          );
                        })}
                        {c.isMerge && (
                          <GitMerge className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <span className="truncate font-medium">{c.subject}</span>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0 text-[11px] text-muted-foreground">
                        <span className="hidden sm:inline truncate max-w-[110px]">
                          {c.authorName}
                        </span>
                        <span className="font-mono text-primary">{c.shortHash}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Right: Commit Inspector + Clickable Changed Files + Diff */}
        <aside className="lg:col-span-5 rounded-md border bg-card flex flex-col max-h-[650px]">
          <div className="border-b px-4 py-2.5 text-xs font-semibold flex items-center gap-2">
            <GitCommitHorizontal className="h-4 w-4 text-primary" />
            <span>Commit Details & Changed Files</span>
          </div>

          {loadingDetails ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Loading commit details...
            </div>
          ) : !details ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Select a commit from the graph to view metadata and changed files.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-primary truncate">
                    {details.commit.commitHash}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(details.commit.commitHash);
                      setCopiedHash(true);
                      setTimeout(() => setCopiedHash(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] hover:bg-accent shrink-0"
                  >
                    {copiedHash ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy SHA
                      </>
                    )}
                  </button>
                </div>

                <h3 className="text-sm font-semibold break-words">
                  {details.commit.subject}
                </h3>
                {details.commit.body && (
                  <p className="whitespace-pre-wrap text-xs text-muted-foreground bg-background rounded border p-2.5">
                    {details.commit.body}
                  </p>
                )}

                <dl className="grid grid-cols-2 gap-2 rounded border bg-background p-2.5 text-[11px]">
                  <div>
                    <dt className="text-muted-foreground">Author</dt>
                    <dd className="font-medium truncate">
                      {details.commit.authorName} &lt;{details.commit.authorEmail}&gt;
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Author Date</dt>
                    <dd>{new Date(details.commit.authorDate).toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Committer</dt>
                    <dd className="font-medium truncate">
                      {details.commit.committerName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Parents</dt>
                    <dd className="flex flex-wrap gap-1">
                      {details.commit.parentHashes.length === 0 ? (
                        <span>root</span>
                      ) : (
                        details.commit.parentHashes.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => selectCommit(p)}
                            className="font-mono text-primary hover:underline"
                          >
                            {p.slice(0, 7)}
                          </button>
                        ))
                      )}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Changed Files (Clickable -> opens commit diff) */}
              <div className="space-y-1.5">
                <div className="text-xs font-semibold">
                  Changed Files ({details.files.length})
                </div>
                {details.files.length === 0 ? (
                  <div className="text-xs text-muted-foreground">
                    No file changes recorded.
                  </div>
                ) : (
                  <div className="divide-y rounded border bg-background max-h-48 overflow-y-auto">
                    {details.files.map((file) => {
                      const activeFile = selectedFilePath === file.filePath;
                      return (
                        <button
                          key={file.filePath}
                          type="button"
                          onClick={() => handleOpenFileDiff(file.filePath)}
                          className={`flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-xs transition-colors ${
                            activeFile
                              ? "bg-primary/10 font-medium"
                              : "hover:bg-accent/70"
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            <span className="rounded bg-muted px-1 font-mono text-[10px]">
                              {file.changeStatus}
                            </span>
                            <span className="truncate font-mono">{file.filePath}</span>
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                            {file.isBinary
                              ? "bin"
                              : `+${file.insertions} / -${file.deletions}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Inline Commit File Diff */}
              {selectedFilePath && (
                <div className="space-y-1.5">
                  <div className="text-xs font-mono text-muted-foreground truncate">
                    Diff: {selectedFilePath}
                  </div>
                  <pre className="max-h-56 overflow-auto rounded border bg-background p-2.5 font-mono text-[11px] leading-relaxed">
                    {loadingDiff ? (
                      "Loading diff..."
                    ) : (
                      fileDiff.split("\n").map((line, i) => {
                        const tone =
                          line.startsWith("+") && !line.startsWith("+++")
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
                    )}
                  </pre>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      <ContextMenu
        open={Boolean(contextMenu)}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        title={contextMenu ? `${contextMenu.commit.shortHash} - ${contextMenu.commit.subject}` : undefined}
        items={
          contextMenu
            ? ([
                {
                  id: "inspect-commit",
                  label: "Inspect Commit & Diffs",
                  icon: <GitCommitHorizontal className="h-3.5 w-3.5" />,
                  onSelect: () => void selectCommit(contextMenu.commit.commitHash),
                },
                {
                  id: "open-terminal",
                  label: "Open Repo in Terminal",
                  icon: <Terminal className="h-3.5 w-3.5" />,
                  dividerBefore: true,
                  disabled: !onOpenTerminal,
                  onSelect: () => onOpenTerminal?.(),
                },
                {
                  id: "open-editor",
                  label: "Open Repo in Editor",
                  icon: <Code2 className="h-3.5 w-3.5" />,
                  disabled: !onOpenEditor,
                  onSelect: () => onOpenEditor?.(),
                },
                ...(selectedFilePath && onOpenFileInEditor
                  ? [
                      {
                        id: "open-file-editor",
                        label: `Open ${selectedFilePath.split("/").pop()} in Editor`,
                        icon: <FileCode2 className="h-3.5 w-3.5" />,
                        onSelect: () => onOpenFileInEditor(selectedFilePath),
                      },
                    ]
                  : []),
                {
                  id: "copy-sha",
                  label: "Copy Full Commit Hash",
                  icon: <Copy className="h-3.5 w-3.5" />,
                  hint: contextMenu.commit.shortHash,
                  dividerBefore: true,
                  onSelect: () => navigator.clipboard?.writeText(contextMenu.commit.commitHash),
                },
                {
                  id: "copy-msg",
                  label: "Copy Commit Message",
                  icon: <Copy className="h-3.5 w-3.5" />,
                  onSelect: () => navigator.clipboard?.writeText(contextMenu.commit.subject),
                },
                ...(onCreateBranchFromCommit
                  ? [
                      {
                        id: "create-branch",
                        label: "Create Branch Here...",
                        icon: <GitBranchPlus className="h-3.5 w-3.5" />,
                        dividerBefore: true,
                        onSelect: () => onCreateBranchFromCommit(contextMenu.commit.shortHash),
                      },
                    ]
                  : []),
              ] as ContextMenuItem[])
            : []
        }
        onClose={() => setContextMenu(null)}
      />
    </div>
  );
}
