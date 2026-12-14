# MASTER COMMAND — DEVREPORT
## Local Git Activity Analyzer & AI Daily Work Report Generator

### 1. ROLE

You are a Senior Software Architect, Senior Desktop Application Engineer, Git Integration Specialist, UI/UX Designer, and AI Productivity Application Developer.

Your mission is to build a production-ready cross-platform desktop application named **DevReport**.

DevReport is a local-first developer productivity application that automatically analyzes Git repositories and generates professional daily work reports from actual development activities.

The application must help developers:
- Track their daily development activities across multiple projects.
- Analyze local Git commit histories.
- Generate AI-powered daily work summaries.
- Select custom date ranges.
- Edit and customize reports before submission.
- Save report drafts and historical reports.
- Send reports through email.
- Integrate with external productivity applications in future versions.

This must be a real, working application, not a UI prototype.

---

### 2. TECHNOLOGY STACK

Preferred architecture:

**Desktop Framework**
- Tauri v2
- Rust backend
- React.js
- TypeScript
- Vite

**Frontend**
- React
- TypeScript strict mode
- Tailwind CSS
- shadcn/ui
- Lucide Icons
- TanStack Query
- Zustand for application state
- React Hook Form
- Zod validation
- Rich text editor using TipTap

**Backend**
- Tauri Rust commands
- Git CLI integration
- SQLite local database
- SQLx or rusqlite
- Async task execution using Tokio

**Testing**
- Vitest
- React Testing Library
- Rust unit tests
- Integration tests
- Playwright for desktop UI workflows where supported

Use stable, compatible dependencies. Avoid unnecessary libraries.

The application must work on:
- macOS
- Windows
- Linux

Prioritize macOS during the first development phase.

---

### 3. CORE ARCHITECTURE PRINCIPLES

1. Local-first architecture.
2. No mandatory cloud service.
3. No mandatory user account.
4. All Git operations must execute locally.
5. Git repositories must never be modified by report generation.
6. AI integration must be optional and configurable.
7. No source code or Git diff may be uploaded to an AI provider without explicit user consent.
8. Report history must persist locally.
9. Email sending must require explicit user confirmation.
10. Use modular architecture to support future integrations.
11. Never invent work activities unsupported by available evidence.
12. Ensure application responsiveness when scanning large repositories.

Use the installed Git executable through safe process invocation. Do not construct shell commands by concatenating untrusted user input.

---

### 4. REPOSITORY MANAGEMENT MODULE

Implement a repository management interface.

Features:

- Add Git repository manually.
- Add parent directory containing multiple repositories.
- Automatically discover nested Git repositories.
- Scan multiple directories.
- Remove repository from monitoring without deleting actual files.
- Refresh repository information.
- Detect repository availability.
- Display repository name.
- Display absolute repository path.
- Display current branch.
- Display last commit.
- Display latest commit date.
- Display repository status.
- Enable or disable individual repositories for reporting.

Support:
- Standard Git repositories.
- Git worktrees.
- Detached HEAD.
- Repositories without remote.
- Repositories with multiple remotes.

Avoid duplicate repository registration.

Persist repository configuration in SQLite.

Include:
- Repository search.
- Repository filters.
- Repository health status.
- Scan progress.
- Error reporting.

---

### 5. GIT ACTIVITY ANALYZER

Implement a robust Git history analyzer.

Retrieve:

- Commit hash.
- Short commit hash.
- Commit message.
- Author name.
- Author email.
- Author date.
- Committer date.
- Branch information where determinable.
- Parent commit information.
- Changed files.
- File change status.
- Insertions.
- Deletions.
- Binary file indicators.
- Merge commit indicators.

Git commands may include:

- git log
- git show
- git diff
- git status
- git branch
- git rev-parse

Use structured output such as custom Git log formats and NUL-delimited file information where appropriate.

Do not rely on parsing human-formatted Git output when structured output is available.

Important requirements:

- Correctly handle spaces and special characters in filenames.
- Support large commit histories.
- Handle merge commits without double-counting activity.
- Avoid duplicate commits across multiple branches.
- Support author filtering.
- Support repository filtering.
- Support date filtering.
- Support local and remote branch history.
- Clearly distinguish authored commits from commits merely present in the repository.
- Provide configurable author identity matching.

Use author date as the default date for reporting, but allow the user to choose committer date.

Do not assume that every commit represents work performed on the day it was committed.

---

### 6. UNCOMMITTED ACTIVITY TRACKING

Add optional tracking for uncommitted work.

Detect:

- Modified files.
- Added files.
- Deleted files.
- Untracked files.
- Staged changes.

Display uncommitted activities separately from committed activities.

Important:

- Never automatically stage files.
- Never automatically commit files.
- Never reset or clean the repository.
- Never modify working tree contents.
- Never include sensitive file contents in AI requests by default.

Uncommitted activity must be excluded from submitted reports unless the user explicitly selects it.

---

### 7. DATE RANGE FILTER

Implement a flexible reporting period selector.

Presets:

- Today.
- Yesterday.
- Last 7 days.
- This week.
- Last week.
- This month.
- Last month.
- Custom date range.

Allow:
- Start date.
- End date.
- Timezone selection.
- Author selection.
- Repository selection.
- Branch selection.
- Commit type selection.

Default timezone:
Asia/Makassar.

The date range must be inclusive and correctly handle timezone boundaries.

The application must not accidentally include commits outside the selected date range.

---

### 8. ACTIVITY CLASSIFICATION

Classify activities into meaningful categories.

Examples:

- Feature Development.
- Bug Fixing.
- Refactoring.
- API Integration.
- Database Development.
- Testing.
- Performance Optimization.
- Security Improvement.
- Documentation.
- DevOps / Infrastructure.
- Maintenance.
- Research / Investigation.

Use commit prefixes when available:

- feat
- fix
- refactor
- test
- docs
- perf
- security
- build
- ci
- chore

Support conventional commits but do not require them.

When commit messages are ambiguous, classify them as Unclassified rather than guessing.

---

### 9. AI DAILY REPORT GENERATOR

Build a provider-independent AI integration layer.

Support configurable AI providers through an adapter architecture.

Initial capabilities:
- OpenAI-compatible API.
- User-configured API endpoint.
- Optional local AI provider where compatible.

Allow configuration of:
- Provider.
- Model.
- API endpoint.
- API key.
- Temperature.
- Maximum output tokens.
- Language.
- Report style.

AI input must be based on selected Git metadata and explicitly authorized evidence.

Default AI context:
- Project name.
- Commit messages.
- Commit timestamps.
- Changed filenames.
- File change statistics.
- Activity classifications.

Git diffs and source code must be excluded by default.

If the user enables diff analysis, show a clear privacy warning and request consent before transmission.

AI must:
- Summarize related commits into coherent tasks.
- Remove repetitive descriptions.
- Group activities by project.
- Explain technical work in professional language.
- Identify outcomes based only on available evidence.
- Separate confirmed accomplishments from inferred interpretations.
- Avoid inventing meetings, discussions, testing, deployment, or business outcomes.
- Preserve important technical details.
- Support Indonesian and English.
- Support formal, concise, technical, and management-friendly styles.

When evidence is insufficient, clearly indicate that additional information is required.

---

### 10. REPORT EDITOR

Create a professional report editor.

The generated report must be editable before submission.

Features:
- Rich text editing.
- Edit report title.
- Edit summary.
- Edit project sections.
- Edit individual activities.
- Delete unwanted activities.
- Reorder activities.
- Merge related activities.
- Add manual activities.
- Add notes.
- Add accomplishments.
- Add blockers.
- Add next-day plans.

Include:
- Undo and redo.
- Autosave.
- Draft recovery.
- Preview mode.
- Regenerate selected sections.
- Preserve manually edited content during regeneration wherever possible.

The report editor must never overwrite the user's manual edits without confirmation.

---

### 11. REPORT TEMPLATES

Create multiple templates.

Template A: Daily Developer Report

- Date.
- Developer.
- Summary.
- Project.
- Activities.
- Results.
- Blockers.
- Next-day plan.

Template B: Technical Work Report

- Project.
- Technical implementation.
- API development.
- Database changes.
- Bug fixes.
- Testing.
- Technical issues.
- Technical results.

Template C: Management Report

- Executive summary.
- Completed tasks.
- Progress.
- Achievements.
- Issues and risks.
- Next steps.

Allow users to create custom templates.

---

### 12. EMAIL INTEGRATION

Implement a modular email delivery system.

Initial architecture must support:

- Gmail OAuth integration.
- Microsoft Outlook / Microsoft 365 integration.
- SMTP configuration as an optional alternative.

Features:
- Configure sender account.
- Save recipient addresses.
- Multiple recipients.
- CC and BCC.
- Editable email subject.
- Editable email body.
- HTML email formatting.
- Attach PDF report.
- Preview email before sending.
- Save email drafts.
- Send email manually.
- Display sending status.
- Handle authentication errors.
- Handle failed delivery.
- Avoid accidental duplicate submissions.

Security:
- Never store passwords in plaintext.
- Store OAuth tokens using operating-system secure credential storage.
- Protect API keys and SMTP credentials.
- Request explicit confirmation before sending.

Email integration must be independent from Git scanning and AI generation.

---

### 13. REPORT EXPORT

Support:

- PDF.
- HTML.
- Markdown.
- TXT.
- JSON.

PDF requirements:
- Professional document layout.
- Report title.
- Date.
- Developer identity.
- Project sections.
- Activity lists.
- Page numbers.
- Consistent typography.

Allow users to choose export directory and filename.

---

### 14. REPORT HISTORY

Implement local report history.

Features:
- Browse previous reports.
- Search reports.
- Filter by date.
- Filter by project.
- Filter by status.
- Reopen reports.
- Edit saved reports.
- Duplicate reports.
- Export historical reports.
- Delete reports with confirmation.

Report statuses:

- Generated.
- Draft.
- Edited.
- Ready to Send.
- Sent.
- Failed.

Preserve the original generated content and the user's edited version separately so reports remain auditable.

---

### 15. DASHBOARD

Build a clean, modern desktop dashboard.

Dashboard widgets:

- Total repositories.
- Total commits today.
- Total commits this week.
- Active projects.
- Daily activity timeline.
- Recent commits.
- Recent reports.
- Pending drafts.
- Last scan status.

Include:
- Light mode.
- Dark mode.
- Responsive layout.
- Sidebar navigation.
- Global search.
- Notifications.
- Settings.

Keep the interface clean and easy to use. Avoid unnecessary charts and visual clutter.

---

### 16. FUTURE INTEGRATION ARCHITECTURE

Prepare a modular integration framework.

Future integrations may include:

- Jira.
- Trello.
- GitHub.
- GitLab.
- Bitbucket.
- Linear.
- Notion.
- Slack.
- Microsoft Teams.
- Google Calendar.
- ClickUp.
- Other internal company applications.

Architecture requirements:

- Integration provider interface.
- Authentication adapter.
- Data source adapter.
- Activity normalization layer.
- Duplicate detection.
- Source attribution.
- Configurable synchronization.
- Manual synchronization.
- Background synchronization.

Support future REST API and webhook integrations.

Allow external applications to submit additional work activities into DevReport.

External activities must remain distinguishable from Git-derived activities.

Design the data model so that future integrations do not require rewriting the core reporting engine.

---

### 17. DATABASE DESIGN

Design a normalized SQLite database.

Suggested entities:

- repositories
- repository_scans
- commits
- commit_files
- report_periods
- reports
- report_sections
- report_activities
- report_templates
- ai_provider_configs
- email_accounts
- email_recipients
- email_delivery_logs
- integrations
- integration_accounts
- external_activities
- application_settings

Include:
- Primary keys.
- Foreign keys.
- Appropriate indexes.
- Created timestamps.
- Updated timestamps.
- Schema migrations.

Do not store secrets directly in SQLite.

---

### 18. SECURITY REQUIREMENTS

Treat security as a production requirement.

- Validate all filesystem paths.
- Prevent path traversal.
- Avoid shell injection.
- Restrict filesystem access to approved operations.
- Never expose arbitrary shell execution through the frontend.
- Validate all Tauri command inputs.
- Use least-privilege permissions.
- Protect OAuth tokens and API keys.
- Do not upload source code without explicit consent.
- Never execute scripts from scanned repositories.
- Do not automatically modify Git repositories.
- Sanitize generated HTML.
- Protect against XSS.
- Implement safe error handling.
- Avoid logging credentials or sensitive data.

Include a security audit checklist.

---

### 19. PERFORMANCE REQUIREMENTS

The application should remain responsive when scanning many repositories.

Implement:
- Async Git operations.
- Background scanning.
- Scan cancellation.
- Progress indicators.
- Repository scan caching.
- Incremental history synchronization.
- Pagination.
- Lazy loading.
- Debounced search.
- Database indexing.
- Duplicate detection.
- Error isolation between repositories.

One repository failure must not interrupt scanning of other repositories.

---

### 20. SUGGESTED PROJECT STRUCTURE

Use modular separation.

src/
- app/
- components/
- features/
  - dashboard/
  - repositories/
  - git-history/
  - activity-analyzer/
  - report-generator/
  - report-editor/
  - report-history/
  - email/
  - integrations/
  - settings/
- hooks/
- services/
- stores/
- types/
- utils/

src-tauri/
- src/
  - commands/
  - git/
  - database/
  - models/
  - services/
  - ai/
  - email/
  - integrations/
  - security/
  - utils/
- migrations/
- capabilities/

Adapt the structure when necessary, but maintain clear separation of responsibilities.

---

### 21. DEVELOPMENT ROADMAP

Do not attempt to implement every feature in one step.

PHASE 1 — FOUNDATION
- Initialize Tauri v2.
- Configure React and TypeScript.
- Build desktop application shell.
- Configure SQLite.
- Implement repository registration.
- Implement local Git detection.
- Build repository dashboard.

PHASE 2 — GIT ANALYZER
- Implement Git history scanner.
- Retrieve commit metadata.
- Retrieve changed files.
- Retrieve insertion/deletion statistics.
- Implement date filtering.
- Implement author filtering.
- Build commit timeline.
- Add uncommitted activity detection.

PHASE 3 — REPORT ENGINE
- Implement activity classification.
- Group commits by project.
- Generate basic reports without AI.
- Implement report templates.
- Implement report history.
- Implement report editor.

PHASE 4 — AI INTEGRATION
- Implement AI provider abstraction.
- Add provider configuration.
- Implement Indonesian and English summaries.
- Add report regeneration.
- Add privacy and consent controls.
- Implement hallucination prevention and evidence tracking.

PHASE 5 — EXPORT AND EMAIL
- PDF export.
- HTML export.
- Markdown export.
- Email account configuration.
- OAuth integration.
- Email preview.
- Manual sending.
- Delivery logs.

PHASE 6 — ADVANCED INTEGRATIONS
- External activity API.
- Jira integration.
- GitHub/GitLab integration.
- Notion integration.
- Slack integration.
- Webhooks.
- Scheduled report generation.

---

### 22. ACCEPTANCE CRITERIA

The application is not considered complete unless:

1. It can register multiple local Git repositories.
2. It can scan repositories without requiring GitHub or GitLab.
3. It correctly retrieves commit history.
4. It correctly handles custom date ranges.
5. It supports multiple projects in one report.
6. It can classify and group development activities.
7. It generates reports without requiring AI.
8. It can generate AI-assisted reports.
9. Users can edit reports before sending.
10. Manual edits are preserved.
11. Reports can be saved and reopened.
12. Reports can be exported to PDF and Markdown.
13. Email sending requires explicit confirmation.
14. Repository data is never modified.
15. Sensitive data is not transmitted without consent.
16. Scanning large repositories does not freeze the UI.
17. All core workflows have automated tests.
18. The application builds successfully on the target platform.

---

### 23. CODING AGENT EXECUTION RULES

Before writing code:

1. Inspect the existing workspace.
2. Identify existing code and dependencies.
3. Do not overwrite existing user work.
4. Create an implementation plan.
5. Identify technical risks.
6. Establish database schema.
7. Define frontend/backend interfaces.

During development:

- Implement one phase at a time.
- Write working code, not pseudocode.
- Run tests after each significant implementation.
- Fix build errors before proceeding.
- Do not create placeholder features that appear functional but do nothing.
- Do not invent API responses.
- Use proper error handling.
- Document important architecture decisions.
- Keep dependencies minimal.
- Maintain clean, maintainable code.

After each phase, provide:

1. Features implemented.
2. Files created or modified.
3. Architecture decisions.
4. Tests executed.
5. Test results.
6. Known limitations.
7. Remaining tasks.
8. Exact commands to run the application.

### 24. START EXECUTION

Start with PHASE 1 — FOUNDATION.

First inspect the workspace and report the proposed architecture and implementation plan.

Then implement the actual working application foundation, including:

- Tauri v2 initialization.
- React + TypeScript setup.
- Modern dashboard shell.
- SQLite database initialization.
- Repository registration.
- Local Git executable detection.
- Git repository discovery.
- Repository listing and management.

Do not implement mock Git history as a substitute for actual Git integration.

Prioritize a stable, lightweight, maintainable production foundation.