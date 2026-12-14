import { create } from "zustand";
import type { AccentTheme } from "@/types/repository";

export type NavSection =
  | "dashboard"
  | "repositories"
  | "git-workspace"
  | "git-history"
  | "report-generator"
  | "report-history"
  | "web-automation"
  | "settings";

interface AppStoreState {
  activeSection: NavSection;
  activeReportId: string | null;
  selectedWorkspaceRepoId: string | null;
  searchQuery: string;
  theme: "light" | "dark" | "system";
  accentTheme: AccentTheme;
  sidebarCollapsed: boolean;
  setActiveSection: (section: NavSection) => void;
  setActiveReportId: (id: string | null) => void;
  setSelectedWorkspaceRepoId: (id: string | null) => void;
  setSearchQuery: (query: string) => void;
  setTheme: (theme: "light" | "dark" | "system") => void;
  setAccentTheme: (accent: AccentTheme) => void;
  toggleSidebarCollapsed: () => void;
}

export const useAppStore = create<AppStoreState>((set) => ({
  activeSection: "dashboard",
  activeReportId: null,
  selectedWorkspaceRepoId: null,
  searchQuery: "",
  theme: "system",
  accentTheme: "terracotta",
  sidebarCollapsed: false,
  setActiveSection: (activeSection) => set({ activeSection }),
  setActiveReportId: (activeReportId) => set({ activeReportId }),
  setSelectedWorkspaceRepoId: (selectedWorkspaceRepoId) => set({ selectedWorkspaceRepoId }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setTheme: (theme) => set({ theme }),
  setAccentTheme: (accentTheme) => set({ accentTheme }),
  toggleSidebarCollapsed: () =>
    set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
}));
