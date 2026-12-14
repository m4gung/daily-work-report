import { useMemo, useState } from "react";
import { Copy, FileEdit, Trash2 } from "lucide-react";
import type { ReportRecord } from "@/types/repository";
import { useAppStore } from "@/stores/useAppStore";

interface ReportHistoryPageProps {
  reports: ReportRecord[];
  isLoading: boolean;
  onOpenReport: (id: string) => Promise<void>;
  onDuplicateReport: (id: string) => Promise<void>;
  onDeleteReport: (id: string) => Promise<void>;
}

const STATUS_TABS = ["all", "generated", "draft", "edited", "ready_to_send", "sent"] as const;

export function ReportHistoryPage({
  reports,
  isLoading,
  onOpenReport,
  onDuplicateReport,
  onDeleteReport,
}: ReportHistoryPageProps) {
  const searchQuery = useAppStore((s) => s.searchQuery);
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return r.title.toLowerCase().includes(q);
    });
  }, [reports, statusFilter, searchQuery]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="border-b pb-5">
        <h1 className="text-2xl font-semibold tracking-tight">Report Archive</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Browse, reopen, duplicate, or manage saved daily work reports.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`min-h-[36px] rounded-md px-3 text-xs font-medium capitalize transition-colors ${
              statusFilter === tab
                ? "bg-foreground text-background"
                : "border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.replace(/_/g, " ")}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="rounded-md border bg-card p-8 text-center text-sm text-muted-foreground">
          Loading report history...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-md border bg-card p-10 text-center text-sm text-muted-foreground">
          No reports found for this filter.
        </div>
      ) : (
        <div className="divide-y rounded-md border bg-card">
          {filtered.map((report) => (
            <div
              key={report.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold truncate">{report.title}</span>
                  <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium uppercase text-muted-foreground">
                    {report.status.replace(/_/g, " ")}
                  </span>
                  <span className="text-xs text-muted-foreground uppercase">
                    {report.language}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">
                  Updated {new Date(report.updatedAt).toLocaleString()}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenReport(report.id)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border bg-background px-3 text-xs font-medium hover:bg-accent"
                >
                  <FileEdit className="h-3.5 w-3.5" />
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateReport(report.id)}
                  aria-label={`Duplicate ${report.title}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border hover:bg-accent"
                >
                  <Copy className="h-4 w-4" />
                </button>
                {confirmDeleteId === report.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteReport(report.id);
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
                    onClick={() => setConfirmDeleteId(report.id)}
                    aria-label={`Delete ${report.title}`}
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
