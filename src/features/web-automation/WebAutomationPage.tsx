import { useState } from "react";
import {
  Crosshair,
  Globe,
  Play,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type {
  PickerSessionResult,
  ReportRecord,
  RunWebAutomationRequest,
  SaveWebProfileRequest,
  WebAutomationFieldMapping,
  WebAutomationProfile,
  WebAutomationRun,
} from "@/types/repository";

interface WebAutomationPageProps {
  profiles: WebAutomationProfile[];
  reports: ReportRecord[];
  runs: WebAutomationRun[];
  onSaveProfile: (req: SaveWebProfileRequest) => Promise<WebAutomationProfile>;
  onDeleteProfile: (id: string) => Promise<void>;
  onOpenBrowserPicker: (profileId: string) => Promise<PickerSessionResult>;
  onRunAutomation: (req: RunWebAutomationRequest) => Promise<WebAutomationRun>;
}

export function WebAutomationPage({
  profiles,
  reports,
  runs,
  onSaveProfile,
  onDeleteProfile,
  onOpenBrowserPicker,
  onRunAutomation,
}: WebAutomationPageProps) {
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("Company Daily Portal");
  const [targetUrl, setTargetUrl] = useState("https://");
  const [browserProfileKey, setBrowserProfileKey] = useState("default-portal");
  const [submitMode, setSubmitMode] = useState<"auto_fill_only" | "auto_submit">(
    "auto_fill_only",
  );
  const [submitSelector, setSubmitSelector] = useState("");
  const [loginCheckSelector, setLoginCheckSelector] = useState("");
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [hasStoredCreds, setHasStoredCreds] = useState(false);
  const [mappings, setMappings] = useState<WebAutomationFieldMapping[]>([
    {
      id: "m-1",
      profileId: "",
      sourceField: "report.full_text",
      targetSelector: "textarea",
      actionType: "fill",
      staticValue: null,
      sortOrder: 0,
    },
  ]);

  const [selectedProfileId, setSelectedProfileId] = useState<string>("");
  const [selectedReportId, setSelectedReportId] = useState<string>("");
  const [pickedSelectors, setPickedSelectors] = useState<string[]>([]);
  const [confirmAutoSubmit, setConfirmAutoSubmit] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeProfileId = selectedProfileId || profiles[0]?.id || "";
  const activeReportId = selectedReportId || reports[0]?.id || "";
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  const loadProfileIntoForm = (profile: WebAutomationProfile) => {
    setEditingId(profile.id);
    setSelectedProfileId(profile.id);
    setName(profile.name);
    setTargetUrl(profile.targetUrl);
    setBrowserProfileKey(profile.browserProfileKey);
    setSubmitMode(profile.submitMode);
    setSubmitSelector(profile.submitSelector ?? "");
    setLoginCheckSelector(profile.loginCheckSelector ?? "");
    setLoginUsername(profile.loginUsername ?? "");
    setLoginPassword("");
    setHasStoredCreds(profile.hasLoginCredentials);
    setMappings(profile.mappings);
  };

  const resetForm = () => {
    setEditingId(undefined);
    setName("");
    setTargetUrl("https://");
    setBrowserProfileKey("default-portal");
    setSubmitMode("auto_fill_only");
    setSubmitSelector("");
    setLoginCheckSelector("");
    setLoginUsername("");
    setLoginPassword("");
    setHasStoredCreds(false);
    setMappings([]);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    try {
      const saved = await onSaveProfile({
        id: editingId,
        name,
        targetUrl,
        browserProfileKey,
        submitMode,
        submitSelector: submitSelector.trim() || null,
        loginCheckSelector: loginCheckSelector.trim() || null,
        isEnabled: true,
        loginUsername: loginUsername.trim() || null,
        loginPassword: loginPassword || null,
        mappings,
      });
      setLoginPassword("");
      setHasStoredCreds(saved.hasLoginCredentials);
      setEditingId(saved.id);
      setSelectedProfileId(saved.id);
      setFeedback(`Saved profile "${saved.name}".`);
    } catch (err) {
      setErrorMsg(getErrorText(err));
    }
  };

  const handleOpenPicker = async () => {
    if (!activeProfile) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusyAction("Browser open. Log in if needed, pick selectors, then close the browser window.");
    try {
      const res = await onOpenBrowserPicker(activeProfile.id);
      setPickedSelectors(res.pickedSelectors);
      setFeedback(
        res.pickedSelectors.length > 0
          ? `Captured ${res.pickedSelectors.length} selector(s) from browser.`
          : "Browser session closed.",
      );
    } catch (err) {
      setErrorMsg(getErrorText(err));
    } finally {
      setBusyAction(null);
    }
  };

  const executeRun = async (confirmed: boolean) => {
    if (!activeProfile || !activeReportId) return;
    setConfirmAutoSubmit(false);
    setErrorMsg(null);
    setFeedback(null);
    setBusyAction(`Running automation on ${activeProfile.name}...`);
    try {
      const run = await onRunAutomation({
        profileId: activeProfile.id,
        reportId: activeReportId,
        confirmed,
      });
      setFeedback(`Automation finished with status: ${run.status}.`);
    } catch (err) {
      setErrorMsg(getErrorText(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunClick = async () => {
    if (!activeProfile || !activeReportId) return;
    if (activeProfile.submitMode === "auto_submit") {
      setConfirmAutoSubmit(true);
      return;
    }
    await executeRun(false);
  };

  const addMappingRow = () => {
    setMappings((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        profileId: editingId ?? "",
        sourceField: "report.full_text",
        targetSelector: "",
        actionType: "fill",
        staticValue: null,
        sortOrder: prev.length,
      },
    ]);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="border-b pb-5">
        <h1 className="text-2xl font-semibold tracking-tight">Web Target Automation</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Open external web portals with a persistent Chromium profile, map report fields to DOM selectors, and automate form entry.
        </p>
      </div>

      {busyAction && (
        <div className="rounded-md border bg-muted/60 px-4 py-3 text-sm">
          {busyAction}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorMsg}
        </div>
      )}

      {feedback && (
        <div className="rounded-md border bg-card px-4 py-3 text-sm">{feedback}</div>
      )}

      {/* Execute Runner Panel */}
      <section className="rounded-md border bg-card p-5 space-y-4">
        <h2 className="text-base font-semibold">Run Automation</h2>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-muted-foreground mb-1">
              Target Web Profile
            </label>
            <select
              value={activeProfileId}
              onChange={(e) => setSelectedProfileId(e.target.value)}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              {profiles.length === 0 && <option value="">No profiles saved</option>}
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.submitMode === "auto_submit" ? "Auto-submit" : "Auto-fill only"})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-muted-foreground mb-1">
              Report to Input
            </label>
            <select
              value={activeReportId}
              onChange={(e) => setSelectedReportId(e.target.value)}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              {reports.length === 0 && <option value="">No reports saved</option>}
              {reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenPicker}
            disabled={!activeProfile || Boolean(busyAction)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-accent disabled:opacity-50"
          >
            <Crosshair className="h-4 w-4" />
            Open Browser & Pick Selectors
          </button>

          <button
            type="button"
            onClick={handleRunClick}
            disabled={!activeProfile || !activeReportId || Boolean(busyAction)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {activeProfile?.submitMode === "auto_submit"
              ? "Auto-Fill & Submit"
              : "Open & Auto-Fill"}
          </button>
        </div>

        {pickedSelectors.length > 0 && (
          <div className="rounded-md border bg-background p-3 space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              Captured Selectors (click to copy)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {pickedSelectors.map((sel, i) => (
                <button
                  key={`${sel}-${i}`}
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(sel)}
                  className="rounded border bg-card px-2 py-1 font-mono text-xs hover:bg-accent"
                >
                  {sel}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Profile Editor */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 rounded-md border bg-card p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">
              {editingId ? "Edit Web Profile" : "New Web Profile"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-primary hover:underline"
              >
                Create New
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Profile Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Browser Profile Key (persists login cookies)
              </label>
              <input
                type="text"
                required
                value={browserProfileKey}
                onChange={(e) => setBrowserProfileKey(e.target.value)}
                className="h-10 w-full rounded-md border bg-background px-3 font-mono text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs text-muted-foreground mb-1">
                Target Web URL
              </label>
              <input
                type="url"
                required
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://portal.company.com/daily-report"
                className="h-10 w-full rounded-md border bg-background px-3 font-mono text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Submission Behavior
              </label>
              <select
                value={submitMode}
                onChange={(e) =>
                  setSubmitMode(e.target.value as "auto_fill_only" | "auto_submit")
                }
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="auto_fill_only">
                  Auto-fill only (pause for manual submit)
                </option>
                <option value="auto_submit">
                  Auto-submit (with confirmation dialog)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Submit Button Selector (for Auto-submit)
              </label>
              <input
                type="text"
                value={submitSelector}
                onChange={(e) => setSubmitSelector(e.target.value)}
                placeholder='button[type="submit"]'
                className="h-10 w-full rounded-md border bg-background px-3 font-mono text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs text-muted-foreground mb-1">
                Login Ready Selector (optional, waits up to 120s for manual SSO/2FA)
              </label>
              <input
                type="text"
                value={loginCheckSelector}
                onChange={(e) => setLoginCheckSelector(e.target.value)}
                placeholder="#report-form"
                className="h-10 w-full rounded-md border bg-background px-3 font-mono text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Auto-Login Username / Email (optional)
              </label>
              <input
                type="text"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="agung@example.com"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Auto-Login Password (stored in OS Keychain)
              </label>
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder={hasStoredCreds ? "Saved in Keychain (leave blank to keep)" : "Enter password"}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 border-t pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Field Mappings</span>
              <button
                type="button"
                onClick={addMappingRow}
                className="inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs hover:bg-accent"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Field
              </button>
            </div>

            {mappings.map((m, idx) => (
              <div
                key={m.id}
                className="grid gap-2 rounded border bg-background p-2.5 sm:grid-cols-12 items-center"
              >
                <select
                  value={m.sourceField}
                  onChange={(e) => {
                    const next = [...mappings];
                    next[idx] = { ...m, sourceField: e.target.value };
                    setMappings(next);
                  }}
                  className="h-9 rounded border bg-card px-2 text-xs sm:col-span-4"
                >
                  <option value="report.title">Report Title</option>
                  <option value="report.date">Report Date</option>
                  <option value="report.full_text">Full Report (Plain Text)</option>
                  <option value="report.full_markdown">Full Report (Markdown)</option>
                  <option value="report.full_html">Full Report (HTML)</option>
                  <option value="report.activities_text">Activities List</option>
                  <option value="custom">Static Value</option>
                </select>

                <input
                  type="text"
                  required
                  value={m.targetSelector}
                  onChange={(e) => {
                    const next = [...mappings];
                    next[idx] = { ...m, targetSelector: e.target.value };
                    setMappings(next);
                  }}
                  placeholder="CSS selector (#notes)"
                  className="h-9 rounded border bg-card px-2 font-mono text-xs sm:col-span-4"
                />

                <select
                  value={m.actionType}
                  onChange={(e) => {
                    const next = [...mappings];
                    next[idx] = { ...m, actionType: e.target.value };
                    setMappings(next);
                  }}
                  className="h-9 rounded border bg-card px-2 text-xs sm:col-span-3"
                >
                  <option value="fill">fill</option>
                  <option value="type">type</option>
                  <option value="rich_text">rich_text</option>
                  <option value="select">select</option>
                  <option value="click">click</option>
                </select>

                <button
                  type="button"
                  onClick={() => setMappings(mappings.filter((_, i) => i !== idx))}
                  aria-label="Remove mapping"
                  className="inline-flex h-9 w-9 items-center justify-center rounded text-destructive hover:bg-destructive/10 sm:col-span-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-foreground px-4 text-sm font-medium text-background hover:opacity-90"
          >
            <Save className="h-4 w-4" />
            Save Profile
          </button>
        </form>

        {/* Saved Profiles & Run Log */}
        <aside className="lg:col-span-5 space-y-6">
          <div className="rounded-md border bg-card">
            <div className="border-b px-5 py-3.5">
              <h2 className="text-sm font-semibold">Saved Web Profiles</h2>
            </div>
            <div className="divide-y">
              {profiles.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  No web profiles saved yet.
                </div>
              ) : (
                profiles.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 p-4 text-sm"
                  >
                    <button
                      type="button"
                      onClick={() => loadProfileIntoForm(p)}
                      className="min-w-0 text-left flex-1"
                    >
                      <div className="flex items-center gap-2 font-medium">
                        <Globe className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span className="truncate">{p.name}</span>
                      </div>
                      <div className="truncate font-mono text-xs text-muted-foreground">
                        {p.targetUrl}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProfile(p.id)}
                      aria-label={`Delete ${p.name}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded border text-destructive hover:bg-destructive/10 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-md border bg-card">
            <div className="border-b px-5 py-3.5">
              <h2 className="text-sm font-semibold">Recent Automation Runs</h2>
            </div>
            <div className="divide-y">
              {runs.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  No automation runs recorded yet.
                </div>
              ) : (
                runs.slice(0, 8).map((run) => (
                  <div
                    key={run.id}
                    className="flex items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">
                        {profiles.find((p) => p.id === run.profileId)?.name ?? "Profile"}
                      </div>
                      {run.errorMessage && (
                        <div className="text-destructive truncate">{run.errorMessage}</div>
                      )}
                    </div>
                    <span className="rounded bg-muted px-2 py-0.5 font-medium shrink-0">
                      {run.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Confirmation Modal for Auto-Submit */}
      {confirmAutoSubmit && activeProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-md border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-base font-semibold">Confirm Auto-Submit</h2>
              <button
                type="button"
                aria-label="Close confirmation"
                onClick={() => setConfirmAutoSubmit(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded hover:bg-accent"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-sm">
              <p>
                This will open <span className="font-mono text-xs">{activeProfile.targetUrl}</span>, fill{" "}
                <strong>{activeProfile.mappings.length}</strong> field(s), and automatically click{" "}
                <span className="font-mono text-xs">{activeProfile.submitSelector || "submit"}</span>.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAutoSubmit(false)}
                className="min-h-[40px] rounded-md border px-4 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => executeRun(true)}
                className="min-h-[40px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
              >
                Confirm & Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function getErrorText(err: unknown): string {
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}
