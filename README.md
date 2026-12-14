# DevReport

**DevReport** is a local-first desktop application built with **Tauri v2**, **Rust**, **React**, **TypeScript**, and **SQLite** for analyzing local Git activity, managing Git workspaces with a visual commit graph, generating structured daily work reports (deterministically or with AI), exporting/emailing reports, and automating daily report entry into web portals.

---

## Key Features

- **Multi-Repository Management** (`src/features/repositories/`):
  - Register local Git repositories manually or discover repositories from parent directories.
  - Inspect branch status, uncommitted changes, remote count, and latest commit metadata.
- **Git History & Git Workspace** (`src/features/git-history/`, `src/features/git-workspace/`):
  - Browse commits with date-range, repository, author, and search filters.
  - Visual SVG commit graph (`CommitGraphView.tsx`) with branch lanes, merge paths, and commit details.
  - Inspect changed files per commit and open side-by-side / inline file diffs on click.
  - Stage/unstage files, discard changes (with confirmation), switch branches, commit, pull, and push.
- **Daily Work Report Editor & AI Generation** (`src/features/report-editor/`, `src-tauri/src/ai/`, `src-tauri/src/services/report_engine.rs`):
  - **Daily Report** template (`tpl-standup-markdown`) as the default first option, plus Daily Developer, Technical Work, and Management templates.
  - Deterministic report generation directly from verified Git commit metadata.
  - Optional AI-assisted generation supporting OpenAI-compatible endpoints and **OpenRouter** (`https://openrouter.ai/api/v1`), with API keys stored in the OS Keychain (`com.devreport.ai`).
  - Rich-text editing powered by **TipTap**.
- **Report History, Export & Email** (`src/features/report-history/`, `src-tauri/src/export/`, `src-tauri/src/email/`):
  - Save, search, and revisit generated reports.
  - Export to **PDF**, **Markdown**, **HTML**, **TXT**, and **JSON**.
  - Send reports via SMTP (`lettre`) with credentials stored in the OS Keychain.
- **Web Target Automation** (`src/features/web-automation/`, `automation-sidecar/index.mjs`):
  - Playwright-based browser sidecar with persistent browser profiles and optional OS Keychain login credentials (`com.devreport.web`).
  - Pre-seeded Taiga Kanban profile (`wp-mitra-kanban`) with automatic Description editor detection and a floating **Fill Report Now** control bar for manual review before saving.

---

## Tech Stack

- **Desktop Shell & Backend**: Tauri v2, Rust (`rusqlite`, `tokio`, `reqwest`, `keyring`, `lettre`, `serde`)
- **Frontend**: React 18, TypeScript, Vite 6, Tailwind CSS, TanStack Query, Zustand, TipTap, Lucide Icons
- **Browser Automation Sidecar**: Node.js + Playwright (`automation-sidecar/index.mjs`)
- **Testing**: Vitest + React Testing Library (`npm test`), Cargo test (`cargo test`)

---

## Prerequisites

- **Node.js** (v18+ recommended) and **npm**
- **Rust** toolchain (`rustc`, `cargo`) and Tauri v2 system prerequisites
- **Git** CLI available in `PATH`
- **Playwright Chromium** (for Web Automation):
  ```bash
  cd automation-sidecar
  npm install
  npx playwright install chromium
  ```

---

## Development

1. Install frontend dependencies:
   ```bash
   npm install
   ```
2. Install automation sidecar dependencies:
   ```bash
   cd automation-sidecar && npm install && cd ..
   ```
3. Run the Tauri desktop app in development mode:
   ```bash
   npm run tauri dev
   ```

---

## Testing & Verification

- **Frontend unit tests**:
  ```bash
  npm test
  ```
- **TypeScript typecheck**:
  ```bash
  npm run typecheck
  ```
- **Rust unit tests**:
  ```bash
  cargo test --manifest-path src-tauri/Cargo.toml
  ```
- **Sidecar syntax check**:
  ```bash
  node --check automation-sidecar/index.mjs
  ```

---

## Production Build

Build the native desktop installer/bundle (for macOS: `DevReport.app` and `.dmg`):

```bash
npm run tauri build
```

Generated bundles are placed under `src-tauri/target/release/bundle/`.

---

## Project Structure

```text
daily-work-report/
├── src/                        # React + TypeScript frontend
│   └── features/
│       ├── dashboard/          # Overview & quick actions
│       ├── repositories/       # Local Git repo registration & health
│       ├── git-history/        # Commit log & filtering
│       ├── git-workspace/      # Commit graph, diffs, staging & branch ops
│       ├── report-editor/      # TipTap editor, deterministic & AI generation
│       ├── report-history/     # Saved reports, export & email
│       ├── web-automation/     # Web profile management & Playwright runner
│       └── settings/           # AI providers, SMTP, & preferences
├── src-tauri/                  # Rust Tauri backend
│   ├── src/
│   │   ├── ai/                 # OpenAI/OpenRouter client & prompt builder
│   │   ├── automation/         # Sidecar launcher & keychain credentials
│   │   ├── commands/           # Tauri IPC commands
│   │   ├── database/           # SQLite migrations & CRUD
│   │   ├── email/              # SMTP sender (lettre)
│   │   ├── export/             # PDF, Markdown, HTML, TXT, JSON exporters
│   │   ├── git/                # Git analyzer & client
│   │   └── services/           # Deterministic report engine
│   ├── icons/                  # App icons (.icns, .ico, .png)
│   └── tauri.conf.json         # Tauri bundle & CSP configuration
├── automation-sidecar/         # Node.js Playwright automation runner
│   └── index.mjs
├── public/                     # Static frontend assets
├── .gitignore
└── package.json
```
