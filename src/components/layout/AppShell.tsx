import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  FileText,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  Globe,
  History,
  LayoutDashboard,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { useAppStore, type NavSection } from "@/stores/useAppStore";
import type { GitEnvironmentStatus } from "@/types/repository";

interface AppShellProps {
  children: ReactNode;
  gitStatus?: GitEnvironmentStatus;
  onThemeChange?: (theme: "light" | "dark") => void;
}

interface NavItem {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
  group: "workspace" | "upcoming";
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, group: "workspace" },
  { id: "repositories", label: "Repositories", icon: FolderGit2, group: "workspace" },
  { id: "git-workspace", label: "Git Workspace", icon: GitBranch, group: "workspace" },
  { id: "git-history", label: "Git History", icon: GitCommitHorizontal, group: "workspace" },
  { id: "report-generator", label: "Report Editor", icon: FileText, group: "workspace" },
  { id: "report-history", label: "Report Archive", icon: History, group: "workspace" },
  { id: "web-automation", label: "Web Automation", icon: Globe, group: "workspace" },
  { id: "settings", label: "Settings", icon: Settings, group: "workspace" },
];

export function AppShell({ children, gitStatus, onThemeChange }: AppShellProps) {
  const {
    activeSection,
    setActiveSection,
    searchQuery,
    setSearchQuery,
    theme,
    setTheme,
    sidebarCollapsed,
    toggleSidebarCollapsed,
  } = useAppStore();

  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        mobileTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const handleSelect = (id: NavSection) => {
    setActiveSection(id);
    if (mobileOpen) {
      setMobileOpen(false);
    }
  };

  const renderNavGroup = (group: "workspace" | "upcoming", heading: string, compact: boolean) => {
    const items = NAV_ITEMS.filter((item) => item.group === group);
    return (
      <div className="space-y-1">
        {!compact && (
          <div className="px-3 pt-2 pb-1 text-[11px] font-medium text-muted-foreground">
            {heading}
          </div>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              title={compact ? item.label : undefined}
              className={`group relative flex min-h-[44px] w-full items-center rounded-md px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                compact ? "justify-center" : "justify-between"
              } ${
                active
                  ? "bg-secondary font-semibold text-foreground"
                  : "font-medium text-muted-foreground hover:bg-accent/70 hover:text-foreground"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-primary"
                />
              )}
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-primary" : ""}`} />
                {!compact && <span className="truncate">{item.label}</span>}
              </span>
              {!compact && group === "upcoming" && (
                <span className="text-[11px] text-muted-foreground">Soon</span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const sidebarFooter = (compact: boolean) => (
    <div className="border-t p-3 text-xs">
      {gitStatus ? (
        <div
          className={`flex items-center gap-2 rounded-md bg-muted/60 px-2.5 py-2 ${
            compact ? "justify-center" : ""
          }`}
          title={gitStatus.available ? (gitStatus.version ?? "Git ready") : "Git CLI not found"}
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full shrink-0 ${
              gitStatus.available ? "bg-emerald-600" : "bg-destructive"
            }`}
          />
          {!compact && (
            <span className="truncate font-mono text-[11px] text-muted-foreground">
              {gitStatus.available ? (gitStatus.version ?? "git ready") : "git missing"}
            </span>
          )}
        </div>
      ) : (
        !compact && <div className="px-2 text-muted-foreground">Checking Git...</div>
      )}
    </div>
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      {/* Desktop rail */}
      <aside
        className={`hidden md:flex shrink-0 flex-col border-r bg-card transition-[width] duration-150 ${
          sidebarCollapsed ? "w-[68px]" : "w-60"
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b px-3">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 px-1.5 min-w-0">
              <img
                src="/devreport-icon.png"
                alt="DevReport"
                className="h-7 w-7 rounded-md shrink-0"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold tracking-tight truncate">DevReport</div>
                <div className="text-[11px] text-muted-foreground truncate">Engineering Logbook</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav aria-label="Primary" className="flex-1 space-y-4 overflow-y-auto p-2">
          {renderNavGroup("workspace", "Workspace", sidebarCollapsed)}
          {renderNavGroup("upcoming", "Planned", sidebarCollapsed)}
        </nav>

        {sidebarFooter(sidebarCollapsed)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => {
              setMobileOpen(false);
              mobileTriggerRef.current?.focus();
            }}
          />
          <aside className="relative z-10 flex w-64 flex-col border-r bg-card">
            <div className="flex h-14 items-center justify-between border-b px-4">
              <div>
                <div className="text-sm font-semibold">DevReport</div>
                <div className="text-[11px] text-muted-foreground">Engineering Logbook</div>
              </div>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => {
                  setMobileOpen(false);
                  mobileTriggerRef.current?.focus();
                }}
                className="inline-flex h-11 w-11 items-center justify-center rounded-md hover:bg-accent"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav aria-label="Mobile" className="flex-1 space-y-4 overflow-y-auto p-2">
              {renderNavGroup("workspace", "Workspace", false)}
              {renderNavGroup("upcoming", "Planned", false)}
            </nav>
            {sidebarFooter(false)}
          </aside>
        </div>
      )}

      <div className="flex flex-1 flex-col overflow-hidden min-w-0">
        <header className="flex h-14 shrink-0 items-center justify-between border-b bg-card px-4 md:px-6 gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <button
              ref={mobileTriggerRef}
              type="button"
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md border bg-background hover:bg-accent md:hidden shrink-0"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter repositories or messages..."
                className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = theme === "dark" ? "light" : "dark";
              setTheme(next);
              onThemeChange?.(next);
            }}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            aria-label="Toggle color theme"
            className="inline-flex h-10 items-center gap-2 rounded-md border bg-background px-3 text-xs font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span className="hidden sm:inline capitalize">{theme}</span>
          </button>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
