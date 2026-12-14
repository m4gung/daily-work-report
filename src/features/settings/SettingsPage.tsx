import { useEffect, useState } from "react";
import { KeyRound, Mail, Plus, Trash2 } from "lucide-react";
import type {
  AccentTheme,
  AiProviderConfig,
  AppSettings,
  EditorPreference,
  EmailAccount,
  SaveAiProviderRequest,
  SaveEmailAccountRequest,
  TerminalPreference,
} from "@/types/repository";

interface SettingsPageProps {
  settings?: AppSettings;
  aiProviders: AiProviderConfig[];
  emailAccounts: EmailAccount[];
  onSave: (next: AppSettings) => Promise<void>;
  onSaveAiProvider: (req: SaveAiProviderRequest) => Promise<AiProviderConfig>;
  onDeleteAiProvider: (id: string) => Promise<void>;
  onSaveEmailAccount: (req: SaveEmailAccountRequest) => Promise<EmailAccount>;
  onDeleteEmailAccount: (id: string) => Promise<void>;
}

const TIMEZONES = [
  "Asia/Makassar",
  "Asia/Jakarta",
  "Asia/Jayapura",
  "Asia/Singapore",
  "UTC",
];

export function SettingsPage({
  settings,
  aiProviders,
  emailAccounts,
  onSave,
  onSaveAiProvider,
  onDeleteAiProvider,
  onSaveEmailAccount,
  onDeleteEmailAccount,
}: SettingsPageProps) {
  const [form, setForm] = useState<AppSettings>({
    timezone: "Asia/Makassar",
    theme: "system",
    gitDateMode: "author",
    defaultReportLanguage: "id",
    defaultEditor: "vscode",
    customEditorCommand: "",
    defaultTerminal: "system",
    accentTheme: "terracotta",
  });
  const [saved, setSaved] = useState(false);

  const [providerForm, setProviderForm] = useState<SaveAiProviderRequest>({
    name: "OpenAI Compatible",
    providerType: "openai_compatible",
    apiEndpoint: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    temperature: 0.2,
    maxTokens: 1500,
    isDefault: true,
    allowDiffUpload: false,
    apiKey: "",
  });
  const [providerMessage, setProviderMessage] = useState<string | null>(null);

  const [emailForm, setEmailForm] = useState<SaveEmailAccountRequest>({
    provider: "gmail_smtp",
    displayName: "",
    emailAddress: "",
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    isDefault: true,
    password: "",
  });
  const [emailMessage, setEmailMessage] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setForm({
        ...settings,
        defaultEditor: settings.defaultEditor ?? "vscode",
        customEditorCommand: settings.customEditorCommand ?? "",
        defaultTerminal: settings.defaultTerminal ?? "system",
        accentTheme: settings.accentTheme ?? "terracotta",
      });
    }
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(form);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setProviderMessage(null);
    const created = await onSaveAiProvider(providerForm);
    setProviderForm((prev) => ({ ...prev, apiKey: "" }));
    setProviderMessage(`Saved provider "${created.name}".`);
  };

  const handleAddEmailAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailMessage(null);
    const created = await onSaveEmailAccount(emailForm);
    setEmailForm((prev) => ({ ...prev, password: "" }));
    setEmailMessage(`Saved email account "${created.emailAddress}".`);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure local reporting defaults and optional AI providers.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-md border bg-card p-5">
        <h2 className="text-base font-semibold">General Reporting Defaults</h2>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Reporting Timezone
            </label>
            <select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Git Date Basis
            </label>
            <select
              value={form.gitDateMode}
              onChange={(e) =>
                setForm({
                  ...form,
                  gitDateMode: e.target.value as AppSettings["gitDateMode"],
                })
              }
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="author">Author Date (Default)</option>
              <option value="committer">Committer Date</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Default Report Language
            </label>
            <select
              value={form.defaultReportLanguage}
              onChange={(e) =>
                setForm({
                  ...form,
                  defaultReportLanguage: e.target.value as AppSettings["defaultReportLanguage"],
                })
              }
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="id">Indonesian</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>

        <div className="border-t pt-4">
          <h3 className="mb-3 text-sm font-semibold">Appearance &amp; Theme</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Theme Mode
              </label>
              <select
                aria-label="Theme Mode"
                value={form.theme}
                onChange={(e) =>
                  setForm({
                    ...form,
                    theme: e.target.value as AppSettings["theme"],
                  })
                }
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="system">System (Auto)</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Accent Palette
              </label>
              <select
                aria-label="Accent Palette"
                value={form.accentTheme ?? "terracotta"}
                onChange={(e) =>
                  setForm({
                    ...form,
                    accentTheme: e.target.value as AccentTheme,
                  })
                }
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="terracotta">Terracotta (Default)</option>
                <option value="cobalt">Cobalt Blue</option>
                <option value="forest">Forest Green</option>
              </select>
            </div>
          </div>
        </div>

        <div className="border-t pt-4">
          <h3 className="mb-3 text-sm font-semibold">Developer Tools (Open Repository)</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Default Text Editor
              </label>
              <select
                aria-label="Default Text Editor"
                value={form.defaultEditor ?? "vscode"}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultEditor: e.target.value as EditorPreference,
                  })
                }
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="vscode">VSCode (code)</option>
                <option value="cursor">Cursor (cursor)</option>
                <option value="zed">Zed (zed)</option>
                <option value="sublime">Sublime Text (subl)</option>
                <option value="windsurf">Windsurf (windsurf)</option>
                <option value="custom">Custom Command</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Default Terminal
              </label>
              <select
                aria-label="Default Terminal"
                value={form.defaultTerminal ?? "system"}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultTerminal: e.target.value as TerminalPreference,
                  })
                }
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="system">System Terminal</option>
                <option value="iterm2">iTerm2</option>
                <option value="warp">Warp</option>
                <option value="ghostty">Ghostty</option>
              </select>
            </div>
          </div>

          {form.defaultEditor === "custom" && (
            <div className="mt-3 space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Custom Editor Command
              </label>
              <input
                type="text"
                value={form.customEditorCommand ?? ""}
                onChange={(e) =>
                  setForm({ ...form, customEditorCommand: e.target.value })
                }
                placeholder="e.g. nvim or /usr/local/bin/idea"
                className="h-10 w-full rounded-md border bg-background px-3 font-mono text-sm"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="submit"
            className="min-h-[44px] rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Save Defaults
          </button>
          {saved && (
            <span className="text-sm text-emerald-600 dark:text-emerald-400">
              Settings saved
            </span>
          )}
        </div>
      </form>

      {/* AI Provider Configuration */}
      <section className="space-y-4 rounded-md border bg-card p-5">
        <div>
          <h2 className="text-base font-semibold">AI Providers (Optional)</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            API keys are stored in your OS Keychain, never in SQLite. Git diffs and source code are excluded by default.
          </p>
        </div>

        {aiProviders.length > 0 && (
          <div className="divide-y rounded-md border bg-background">
            {aiProviders.map((provider) => (
              <div
                key={provider.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{provider.name}</span>
                    {provider.isDefault && (
                      <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                        default
                      </span>
                    )}
                    {provider.hasApiKey && (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                        <KeyRound className="h-3 w-3" />
                        key stored
                      </span>
                    )}
                  </div>
                  <div className="truncate font-mono text-xs text-muted-foreground">
                    {provider.model} at {provider.apiEndpoint}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteAiProvider(provider.id)}
                  aria-label={`Delete ${provider.name}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAddProvider} className="space-y-4 border-t pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Provider Label
              </label>
              <input
                type="text"
                required
                value={providerForm.name}
                onChange={(e) =>
                  setProviderForm({ ...providerForm, name: e.target.value })
                }
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Provider Type
              </label>
              <select
                value={providerForm.providerType}
                onChange={(e) => {
                  const ptype = e.target.value;
                  if (ptype === "openrouter") {
                    setProviderForm({
                      ...providerForm,
                      name: "OpenRouter",
                      providerType: ptype,
                      apiEndpoint: "https://openrouter.ai/api/v1",
                      model: "openai/gpt-4o-mini",
                    });
                  } else if (ptype === "ollama") {
                    setProviderForm({
                      ...providerForm,
                      name: "Local Ollama",
                      providerType: ptype,
                      apiEndpoint: "http://localhost:11434/v1",
                      model: "llama3.1",
                    });
                  } else {
                    setProviderForm({
                      ...providerForm,
                      name: "OpenAI Compatible",
                      providerType: ptype,
                      apiEndpoint: "https://api.openai.com/v1",
                      model: "gpt-4o-mini",
                    });
                  }
                }}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="openai_compatible">OpenAI-Compatible API</option>
                <option value="openrouter">OpenRouter</option>
                <option value="ollama">Local Ollama (OpenAI-Compatible)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                API Endpoint
              </label>
              <input
                type="url"
                required
                value={providerForm.apiEndpoint}
                onChange={(e) =>
                  setProviderForm({ ...providerForm, apiEndpoint: e.target.value })
                }
                className="h-10 w-full rounded-md border bg-background px-3 font-mono text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">Model</label>
              <input
                type="text"
                required
                list="ai-model-suggestions"
                value={providerForm.model}
                onChange={(e) =>
                  setProviderForm({ ...providerForm, model: e.target.value })
                }
                className="h-10 w-full rounded-md border bg-background px-3 font-mono text-xs"
              />
              <datalist id="ai-model-suggestions">
                <option value="openai/gpt-4o-mini" />
                <option value="anthropic/claude-3.5-sonnet" />
                <option value="google/gemini-2.0-flash-001" />
                <option value="deepseek/deepseek-chat" />
                <option value="meta-llama/llama-3.3-70b-instruct" />
                <option value="gpt-4o-mini" />
                <option value="llama3.1" />
              </datalist>
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                API Key (stored in OS Keychain)
              </label>
              <input
                type="password"
                value={providerForm.apiKey ?? ""}
                onChange={(e) =>
                  setProviderForm({ ...providerForm, apiKey: e.target.value })
                }
                placeholder="Optional for local Ollama"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-muted-foreground mb-1">
                  Temperature
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="1"
                  value={providerForm.temperature}
                  onChange={(e) =>
                    setProviderForm({
                      ...providerForm,
                      temperature: Number(e.target.value),
                    })
                  }
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1">
                  Max Tokens
                </label>
                <input
                  type="number"
                  min="200"
                  max="8000"
                  value={providerForm.maxTokens}
                  onChange={(e) =>
                    setProviderForm({
                      ...providerForm,
                      maxTokens: Number(e.target.value),
                    })
                  }
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex min-h-[36px] items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={providerForm.isDefault}
                onChange={(e) =>
                  setProviderForm({ ...providerForm, isDefault: e.target.checked })
                }
                className="h-4 w-4 rounded border-input accent-primary"
              />
              Set as default AI provider
            </label>

            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-accent"
            >
              <Plus className="h-4 w-4" />
              Save AI Provider
            </button>
          </div>

          {providerMessage && (
            <div className="text-xs text-emerald-600 dark:text-emerald-400">
              {providerMessage}
            </div>
          )}
        </form>
      </section>

      {/* Email Account Configuration */}
      <section className="space-y-4 rounded-md border bg-card p-5">
        <div>
          <h2 className="text-base font-semibold">Email Delivery Accounts (SMTP)</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Passwords and App Passwords are stored in your OS Keychain. Email sending always requires explicit confirmation.
          </p>
        </div>

        {emailAccounts.length > 0 && (
          <div className="divide-y rounded-md border bg-background">
            {emailAccounts.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-medium">{acc.emailAddress}</span>
                    {acc.isDefault && (
                      <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                        default
                      </span>
                    )}
                    {acc.hasPassword && (
                      <span className="text-xs text-emerald-600 dark:text-emerald-400">
                        credentials stored
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {acc.smtpHost}:{acc.smtpPort}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteEmailAccount(acc.id)}
                  aria-label={`Delete ${acc.emailAddress}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAddEmailAccount} className="space-y-4 border-t pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-muted-foreground mb-1">Preset</label>
              <select
                value={emailForm.provider}
                onChange={(e) => {
                  const p = e.target.value;
                  if (p === "gmail_smtp") {
                    setEmailForm({
                      ...emailForm,
                      provider: p,
                      smtpHost: "smtp.gmail.com",
                      smtpPort: 587,
                    });
                  } else if (p === "outlook_smtp") {
                    setEmailForm({
                      ...emailForm,
                      provider: p,
                      smtpHost: "smtp.office365.com",
                      smtpPort: 587,
                    });
                  } else {
                    setEmailForm({ ...emailForm, provider: p });
                  }
                }}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="gmail_smtp">Gmail (SMTP + App Password)</option>
                <option value="outlook_smtp">Microsoft 365 / Outlook (SMTP)</option>
                <option value="custom_smtp">Custom SMTP</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Sender Display Name
              </label>
              <input
                type="text"
                value={emailForm.displayName}
                onChange={(e) =>
                  setEmailForm({ ...emailForm, displayName: e.target.value })
                }
                placeholder="Agung"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={emailForm.emailAddress}
                onChange={(e) =>
                  setEmailForm({ ...emailForm, emailAddress: e.target.value })
                }
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Password / App Password
              </label>
              <input
                type="password"
                required
                value={emailForm.password ?? ""}
                onChange={(e) =>
                  setEmailForm({ ...emailForm, password: e.target.value })
                }
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                SMTP Host
              </label>
              <input
                type="text"
                required
                value={emailForm.smtpHost}
                onChange={(e) =>
                  setEmailForm({ ...emailForm, smtpHost: e.target.value })
                }
                className="h-10 w-full rounded-md border bg-background px-3 font-mono text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                SMTP Port (STARTTLS)
              </label>
              <input
                type="number"
                required
                value={emailForm.smtpPort}
                onChange={(e) =>
                  setEmailForm({ ...emailForm, smtpPort: Number(e.target.value) })
                }
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex min-h-[36px] items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={emailForm.isDefault}
                onChange={(e) =>
                  setEmailForm({ ...emailForm, isDefault: e.target.checked })
                }
                className="h-4 w-4 rounded border-input accent-primary"
              />
              Set as default sender account
            </label>

            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-accent"
            >
              <Plus className="h-4 w-4" />
              Save Email Account
            </button>
          </div>

          {emailMessage && (
            <div className="text-xs text-emerald-600 dark:text-emerald-400">
              {emailMessage}
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
