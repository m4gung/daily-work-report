import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, FolderGit2, GitBranch, Search, X } from "lucide-react";
import type { Repository } from "@/types/repository";

export function getRepoDisplayName(repo: Pick<Repository, "name" | "alias">): string {
  const trimmed = repo.alias?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : repo.name;
}

interface RepositoryComboboxProps {
  repositories: Repository[];
  value: string;
  onChange: (repoId: string) => void;
  onContextMenuRepo?: (e: React.MouseEvent, repo: Repository) => void;
  placeholder?: string;
}

export function RepositoryCombobox({
  repositories,
  value,
  onChange,
  onContextMenuRepo,
  placeholder = "Select repository...",
}: RepositoryComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedRepo = useMemo(
    () => repositories.find((r) => r.id === value) ?? null,
    [repositories, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return repositories;
    return repositories.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.alias?.toLowerCase().includes(q) ?? false) ||
        r.path.toLowerCase().includes(q) ||
        (r.currentBranch?.toLowerCase().includes(q) ?? false),
    );
  }, [repositories, query]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 0);
    } else {
      setQuery("");
    }
  }, [open]);

  return (
    <div ref={containerRef} className="relative min-w-[260px] max-w-sm flex-1">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select repository"
        onClick={() => setOpen((prev) => !prev)}
        onContextMenu={(e) => {
          if (selectedRepo && onContextMenuRepo) {
            onContextMenuRepo(e, selectedRepo);
          }
        }}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-background px-3 text-left text-sm transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex min-w-0 items-center gap-2">
          <FolderGit2 className="h-4 w-4 shrink-0 text-primary" />
          {selectedRepo ? (
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate font-medium">
                {getRepoDisplayName(selectedRepo)}
              </span>
              {selectedRepo.currentBranch && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-secondary-foreground">
                  <GitBranch className="h-3 w-3" />
                  {selectedRepo.currentBranch}
                </span>
              )}
            </span>
          ) : (
            <span className="text-muted-foreground">{placeholder}</span>
          )}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-full z-40 mt-1.5 w-full min-w-[320px] rounded-md border bg-card text-card-foreground shadow-lg"
        >
          <div className="flex items-center gap-2 border-b px-2.5 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search repo by alias, name, branch, or path..."
              className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto p-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                No matching repositories.
              </div>
            ) : (
              filtered.map((repo) => {
                const isSelected = repo.id === value;
                const displayName = getRepoDisplayName(repo);
                const hasAlias = Boolean(repo.alias?.trim());
                return (
                  <button
                    key={repo.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(repo.id);
                      setOpen(false);
                    }}
                    onContextMenu={(e) => {
                      if (onContextMenuRepo) {
                        onContextMenuRepo(e, repo);
                      }
                    }}
                    className={`flex w-full items-start justify-between gap-2 rounded-sm px-2.5 py-2 text-left transition-colors ${
                      isSelected ? "bg-secondary" : "hover:bg-accent/70"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {displayName}
                        </span>
                        {hasAlias && (
                          <span className="truncate rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {repo.name}
                          </span>
                        )}
                        {repo.currentBranch && (
                          <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-muted-foreground">
                            <GitBranch className="h-2.5 w-2.5" />
                            {repo.currentBranch}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                        {repo.path}
                      </div>
                    </div>
                    {isSelected && (
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
