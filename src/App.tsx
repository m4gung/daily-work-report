import { useEffect, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { GitHistoryPage } from "@/features/git-history/GitHistoryPage";
import { GitWorkspacePage } from "@/features/git-workspace/GitWorkspacePage";
import { ReportEditorPage } from "@/features/report-editor/ReportEditorPage";
import { ReportHistoryPage } from "@/features/report-history/ReportHistoryPage";
import { RepositoriesPage } from "@/features/repositories/RepositoriesPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { WebAutomationPage } from "@/features/web-automation/WebAutomationPage";
import { tauriApi } from "@/services/tauri";
import { useAppStore } from "@/stores/useAppStore";
import type {
  AppSettings,
  CommitQueryFilter,
  GenerateAiReportRequest,
  GenerateReportRequest,
  RunWebAutomationRequest,
  SaveAiProviderRequest,
  SaveEmailAccountRequest,
  SaveReportRequest,
  SaveWebProfileRequest,
  SendReportEmailRequest,
} from "@/types/repository";

const queryClient = new QueryClient();

function DevReportWorkspace() {
  const qc = useQueryClient();
  const {
    activeSection,
    setActiveSection,
    activeReportId,
    setActiveReportId,
    theme,
    setTheme,
  } = useAppStore();

  const [commitFilter, setCommitFilter] = useState<CommitQueryFilter>({
    limit: 300,
    includeMerges: true,
  });

  const gitStatusQuery = useQuery({
    queryKey: ["git-environment"],
    queryFn: tauriApi.checkGitEnvironment,
  });

  const repositoriesQuery = useQuery({
    queryKey: ["repositories"],
    queryFn: tauriApi.listRepositories,
  });

  const dashboardQuery = useQuery({
    queryKey: ["dashboard-summary"],
    queryFn: tauriApi.getDashboardSummary,
  });

  const settingsQuery = useQuery({
    queryKey: ["app-settings"],
    queryFn: tauriApi.getAppSettings,
  });

  const commitsQuery = useQuery({
    queryKey: ["commits", commitFilter],
    queryFn: () => tauriApi.queryCommits(commitFilter),
  });

  const authorsQuery = useQuery({
    queryKey: ["commit-authors"],
    queryFn: tauriApi.listCommitAuthors,
  });

  const uncommittedQuery = useQuery({
    queryKey: ["uncommitted-activities"],
    queryFn: tauriApi.getUncommittedActivities,
  });

  const templatesQuery = useQuery({
    queryKey: ["report-templates"],
    queryFn: tauriApi.listReportTemplates,
  });

  const reportsQuery = useQuery({
    queryKey: ["reports"],
    queryFn: () => tauriApi.listReports(),
  });

  const activeReportQuery = useQuery({
    queryKey: ["report", activeReportId],
    queryFn: () => tauriApi.getReport(activeReportId!),
    enabled: Boolean(activeReportId),
  });

  const aiProvidersQuery = useQuery({
    queryKey: ["ai-providers"],
    queryFn: tauriApi.listAiProviders,
  });

  const emailAccountsQuery = useQuery({
    queryKey: ["email-accounts"],
    queryFn: tauriApi.listEmailAccounts,
  });

  const webProfilesQuery = useQuery({
    queryKey: ["web-profiles"],
    queryFn: tauriApi.listWebProfiles,
  });

  const webRunsQuery = useQuery({
    queryKey: ["web-runs"],
    queryFn: tauriApi.listWebAutomationRuns,
  });

  useEffect(() => {
    const root = document.documentElement;
    const isDark =
      theme === "dark" ||
      (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    root.classList.toggle("dark", isDark);
  }, [theme]);

  useEffect(() => {
    if (settingsQuery.data?.theme) {
      setTheme(settingsQuery.data.theme);
    }
  }, [settingsQuery.data?.theme, setTheme]);

  const invalidateAllWorkspaceQueries = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["repositories"] }),
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] }),
      qc.invalidateQueries({ queryKey: ["commits"] }),
      qc.invalidateQueries({ queryKey: ["commit-authors"] }),
      qc.invalidateQueries({ queryKey: ["uncommitted-activities"] }),
    ]);
  };

  const invalidateReportQueries = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["reports"] }),
      qc.invalidateQueries({ queryKey: ["report", activeReportId] }),
    ]);
  };

  const refreshAllMutation = useMutation({
    mutationFn: tauriApi.refreshAllRepositories,
    onSuccess: invalidateAllWorkspaceQueries,
  });

  const scanCommitsMutation = useMutation({
    mutationFn: (params: {
      repositoryIds?: string[];
      sinceIso?: string;
      untilIso?: string;
    }) => tauriApi.scanCommits(params),
    onSuccess: invalidateAllWorkspaceQueries,
  });

  const registerMutation = useMutation({
    mutationFn: tauriApi.registerRepository,
    onSuccess: invalidateAllWorkspaceQueries,
  });

  const discoverMutation = useMutation({
    mutationFn: (rootPath: string) =>
      tauriApi.discoverAndRegisterRepositories(rootPath, 4),
    onSuccess: invalidateAllWorkspaceQueries,
  });

  const refreshOneMutation = useMutation({
    mutationFn: tauriApi.refreshRepository,
    onSuccess: invalidateAllWorkspaceQueries,
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      tauriApi.toggleRepositoryEnabled(id, enabled),
    onSuccess: invalidateAllWorkspaceQueries,
  });

  const removeMutation = useMutation({
    mutationFn: tauriApi.removeRepository,
    onSuccess: invalidateAllWorkspaceQueries,
  });

  const saveSettingsMutation = useMutation({
    mutationFn: (settings: AppSettings) => tauriApi.updateAppSettings(settings),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["app-settings"] }),
  });

  const generateReportMutation = useMutation({
    mutationFn: (req: GenerateReportRequest) =>
      tauriApi.generateDeterministicReport(req),
    onSuccess: async (created) => {
      setActiveReportId(created.id);
      await qc.invalidateQueries({ queryKey: ["reports"] });
    },
  });

  const generateAiReportMutation = useMutation({
    mutationFn: (req: GenerateAiReportRequest) => tauriApi.generateAiReport(req),
    onSuccess: async (created) => {
      setActiveReportId(created.id);
      await qc.invalidateQueries({ queryKey: ["reports"] });
    },
  });

  const saveAiProviderMutation = useMutation({
    mutationFn: (req: SaveAiProviderRequest) => tauriApi.saveAiProvider(req),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-providers"] }),
  });

  const deleteAiProviderMutation = useMutation({
    mutationFn: tauriApi.deleteAiProvider,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-providers"] }),
  });

  const saveEmailAccountMutation = useMutation({
    mutationFn: (req: SaveEmailAccountRequest) => tauriApi.saveEmailAccount(req),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["email-accounts"] }),
  });

  const deleteEmailAccountMutation = useMutation({
    mutationFn: tauriApi.deleteEmailAccount,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["email-accounts"] }),
  });

  const sendEmailMutation = useMutation({
    mutationFn: (req: SendReportEmailRequest) => tauriApi.sendReportEmail(req),
    onSuccess: invalidateReportQueries,
  });

  const saveWebProfileMutation = useMutation({
    mutationFn: (req: SaveWebProfileRequest) => tauriApi.saveWebProfile(req),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["web-profiles"] }),
  });

  const deleteWebProfileMutation = useMutation({
    mutationFn: tauriApi.deleteWebProfile,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["web-profiles"] }),
  });

  const runWebAutomationMutation = useMutation({
    mutationFn: (req: RunWebAutomationRequest) => tauriApi.runWebAutomation(req),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["web-runs"] }),
  });

  const saveReportMutation = useMutation({
    mutationFn: (req: SaveReportRequest) => tauriApi.saveReport(req),
    onSuccess: invalidateReportQueries,
  });

  const duplicateReportMutation = useMutation({
    mutationFn: tauriApi.duplicateReport,
    onSuccess: async (copy) => {
      setActiveReportId(copy.id);
      setActiveSection("report-generator");
      await qc.invalidateQueries({ queryKey: ["reports"] });
    },
  });

  const deleteReportMutation = useMutation({
    mutationFn: tauriApi.deleteReport,
    onSuccess: async (_data, deletedId) => {
      if (activeReportId === deletedId) {
        setActiveReportId(null);
      }
      await qc.invalidateQueries({ queryKey: ["reports"] });
    },
  });

  return (
    <AppShell gitStatus={gitStatusQuery.data}>
      {activeSection === "dashboard" && (
        <DashboardPage
          summary={dashboardQuery.data}
          gitStatus={gitStatusQuery.data}
          isLoading={dashboardQuery.isLoading}
          onRefreshAll={() => refreshAllMutation.mutate()}
          onScanCommits={() => scanCommitsMutation.mutate({})}
          isRefreshing={refreshAllMutation.isPending}
          isScanningCommits={scanCommitsMutation.isPending}
        />
      )}

      {activeSection === "repositories" && (
        <RepositoriesPage
          repositories={repositoriesQuery.data ?? []}
          isLoading={repositoriesQuery.isLoading}
          onRegisterRepo={async (path) => {
            await registerMutation.mutateAsync(path);
          }}
          onDiscoverRepos={(rootPath) => discoverMutation.mutateAsync(rootPath)}
          onRefreshRepo={async (id) => {
            await refreshOneMutation.mutateAsync(id);
          }}
          onToggleEnabled={async (id, enabled) => {
            await toggleMutation.mutateAsync({ id, enabled });
          }}
          onRemoveRepo={async (id) => {
            await removeMutation.mutateAsync(id);
          }}
        />
      )}

      {activeSection === "git-workspace" && (
        <GitWorkspacePage
          repositories={repositoriesQuery.data ?? []}
          onCloneRepo={async (url, targetDir) => {
            const repo = await tauriApi.cloneGitRepository(url, targetDir);
            await invalidateAllWorkspaceQueries();
            return repo;
          }}
          onLoadStatus={tauriApi.getGitWorkspaceStatus}
          onLoadGraph={tauriApi.getGitCommitGraph}
          onLoadCommitDetails={tauriApi.getGitCommitDetails}
          onLoadCommitFileDiff={tauriApi.getGitCommitFileDiff}
          onLoadDiff={tauriApi.getGitFileDiff}
          onStageFiles={tauriApi.gitStageFiles}
          onUnstageFiles={tauriApi.gitUnstageFiles}
          onDiscardFile={tauriApi.gitDiscardFile}
          onCommit={async (repoId, message, amend) => {
            const out = await tauriApi.gitCommit(repoId, message, amend);
            await invalidateAllWorkspaceQueries();
            return out;
          }}
          onCreateBranch={tauriApi.gitCreateBranch}
          onCheckoutBranch={async (repoId, name) => {
            await tauriApi.gitCheckoutBranch(repoId, name);
            await invalidateAllWorkspaceQueries();
          }}
          onDeleteBranch={tauriApi.gitDeleteBranch}
          onSyncRemote={tauriApi.gitSyncRemote}
          onManageStash={tauriApi.gitManageStash}
        />
      )}

      {activeSection === "git-history" && (
        <GitHistoryPage
          repositories={repositoriesQuery.data ?? []}
          commits={commitsQuery.data ?? []}
          authors={authorsQuery.data ?? []}
          uncommitted={uncommittedQuery.data ?? []}
          isLoadingCommits={commitsQuery.isLoading}
          isScanning={scanCommitsMutation.isPending}
          timezone={settingsQuery.data?.timezone ?? "Asia/Makassar"}
          defaultDateMode={settingsQuery.data?.gitDateMode ?? "author"}
          onFilterChange={setCommitFilter}
          onScanHistory={(params) => scanCommitsMutation.mutateAsync(params)}
          onRefreshUncommitted={() =>
            qc.invalidateQueries({ queryKey: ["uncommitted-activities"] })
          }
        />
      )}

      {activeSection === "report-generator" && (
        <ReportEditorPage
          templates={templatesQuery.data ?? []}
          repositories={repositoriesQuery.data ?? []}
          aiProviders={aiProvidersQuery.data ?? []}
          emailAccounts={emailAccountsQuery.data ?? []}
          activeReport={activeReportQuery.data ?? null}
          timezone={settingsQuery.data?.timezone ?? "Asia/Makassar"}
          defaultLanguage={settingsQuery.data?.defaultReportLanguage ?? "id"}
          defaultDateMode={settingsQuery.data?.gitDateMode ?? "author"}
          isGenerating={
            generateReportMutation.isPending || generateAiReportMutation.isPending
          }
          isSaving={saveReportMutation.isPending}
          onGenerate={(req) => generateReportMutation.mutateAsync(req)}
          onGenerateAi={(req) => generateAiReportMutation.mutateAsync(req)}
          onSave={(req) => saveReportMutation.mutateAsync(req)}
          onExport={(reportId, format, targetPath) =>
            tauriApi.exportReport(reportId, format, targetPath)
          }
          onSendEmail={(req) => sendEmailMutation.mutateAsync(req)}
        />
      )}

      {activeSection === "report-history" && (
        <ReportHistoryPage
          reports={reportsQuery.data ?? []}
          isLoading={reportsQuery.isLoading}
          onOpenReport={async (id) => {
            setActiveReportId(id);
            setActiveSection("report-generator");
          }}
          onDuplicateReport={async (id) => {
            await duplicateReportMutation.mutateAsync(id);
          }}
          onDeleteReport={async (id) => {
            await deleteReportMutation.mutateAsync(id);
          }}
        />
      )}

      {activeSection === "web-automation" && (
        <WebAutomationPage
          profiles={webProfilesQuery.data ?? []}
          reports={reportsQuery.data ?? []}
          runs={webRunsQuery.data ?? []}
          onSaveProfile={(req) => saveWebProfileMutation.mutateAsync(req)}
          onDeleteProfile={(id) => deleteWebProfileMutation.mutateAsync(id)}
          onOpenBrowserPicker={(profileId) =>
            tauriApi.openWebProfileBrowser(profileId)
          }
          onRunAutomation={(req) => runWebAutomationMutation.mutateAsync(req)}
        />
      )}

      {activeSection === "settings" && (
        <SettingsPage
          settings={settingsQuery.data}
          aiProviders={aiProvidersQuery.data ?? []}
          emailAccounts={emailAccountsQuery.data ?? []}
          onSave={async (next) => {
            await saveSettingsMutation.mutateAsync({ ...next, theme });
          }}
          onSaveAiProvider={(req) => saveAiProviderMutation.mutateAsync(req)}
          onDeleteAiProvider={(id) => deleteAiProviderMutation.mutateAsync(id)}
          onSaveEmailAccount={(req) => saveEmailAccountMutation.mutateAsync(req)}
          onDeleteEmailAccount={(id) => deleteEmailAccountMutation.mutateAsync(id)}
        />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <DevReportWorkspace />
    </QueryClientProvider>
  );
}
