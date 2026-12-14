import { create } from "zustand";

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
  searchQuery: string;
  theme: "light" | "dark" | "system";
  sidebarCollapsed: boolean;
  setActiveSection: (section: NavSection) => void;
  setActiveReportId: (id: string | null) => void;
  setSearchQuery: (query: string) => void;
  setTheme: (theme: "light" | "dark" | "system") => void;
  toggleSidebarCollapsed: () => void;
}

export const useAppStore = create<AppStoreState>((set) => ({
  activeSection: "dashboard",
  activeReportId: null,
  searchQuery: "",
  theme: "system",
  sidebarCollapsed: false,
  setActiveSection: (activeSection) => set({ activeSection }),
  setActiveReportId: (activeReportId) => set({ activeReportId }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setTheme: (theme) => set({ theme }),
  toggleSidebarCollapsed: () =>
    set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
}));
