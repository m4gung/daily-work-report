# DEVREPORT — GIT CLIENT & REPOSITORY MANAGEMENT EXTENSION

## MASTER FEATURE EXPANSION

Extend the existing DevReport application into a lightweight, modern, cross-platform Git GUI client.

The application must combine:

1. Local Git Repository Management.
2. Visual Git Client.
3. Developer Productivity Workspace.
4. AI Daily Work Report Generator.

Take inspiration from GitKraken, Sourcetree, Gittyup, and similar Git clients.

IMPORTANT:
Do not clone their entire interfaces or unnecessarily reproduce every advanced feature.

Build a simpler, cleaner, faster, and developer-friendly experience.

The existing Daily Report functionality must remain intact and become more powerful through deeper Git integration.

---

# 1. GIT ENGINE ARCHITECTURE

Use Git CLI as the primary Git execution engine.

Rust backend must communicate with Git through safe process execution.

Requirements:

- Detect installed Git executable.
- Detect Git version.
- Support configurable Git executable path.
- Support standard Git configuration.
- Support SSH authentication.
- Support HTTPS authentication.
- Support multiple remotes.
- Support Git worktrees.
- Support repositories without remotes.
- Support detached HEAD.
- Support repositories with large histories.
- Support submodules.

Do not expose arbitrary shell execution to the frontend.

Implement a dedicated Git service layer with typed commands and structured responses.

Use argument arrays rather than shell command concatenation.

Use structured output, NUL-delimited formats, and explicit error handling.

All Git operations must be asynchronous and cancellable where possible.

The frontend must never freeze during Git operations.

---

# 2. REPOSITORY MANAGEMENT

Build a complete repository management workspace.

Features:

- Add local repository.
- Clone remote repository.
- Discover repositories inside selected parent directories.
- Import existing repository.
- Remove repository from application.
- Refresh repository.
- Rename repository display label.
- Favorite repositories.
- Group repositories.
- Search repositories.
- Sort repositories.
- Recent repositories.
- Repository health monitoring.

Display:

- Repository name.
- Repository path.
- Current branch.
- Latest commit.
- Last activity.
- Working tree status.
- Remote connection status.
- Ahead/behind information.

Repository operations must never delete repository files unless a separate explicit delete-from-disk operation is implemented with strong confirmation.

Provide repository switcher with keyboard shortcuts.

---

# 3. GIT WORKSPACE

Create the main Git workspace.

Suggested layout:

LEFT SIDEBAR:
- Repository explorer.
- Branch list.
- Remote branches.
- Tags.
- Stashes.

CENTER:
- Commit history.
- Commit graph.
- Changes list.
- Diff viewer.

RIGHT PANEL:
- Commit details.
- File details.
- Diff details.
- Author information.

BOTTOM PANEL:
- Git operation status.
- Progress.
- Errors.
- Optional integrated terminal.

Allow:
- Resizable panels.
- Collapsible panels.
- Tab navigation.
- Dark mode.
- Light mode.

The interface must be intuitive and avoid unnecessary visual complexity.

---

# 4. CHANGES & STAGING MANAGEMENT

Implement a production-ready Git Changes interface.

Display separate sections:

- Staged Changes.
- Unstaged Changes.
- Untracked Files.
- Conflicted Files.

Support:

- Stage individual file.
- Unstage individual file.
- Stage all.
- Unstage all.
- Stage selected lines.
- Stage selected hunks.
- Unstage selected hunks.
- Discard selected file changes.
- Discard selected hunk changes.
- Rename detection.
- File status indicators.
- Binary file indicators.

Implement:

- Unified diff.
- Side-by-side diff.
- Syntax highlighting.
- Line numbers.
- Added line indicators.
- Deleted line indicators.
- Changed line indicators.
- Search within diff.
- Copy selected diff.
- Open file in external editor.

Important:
Discard operations must require confirmation.

Never discard or overwrite user changes silently.

Handle files with spaces, Unicode, and special characters.

Support large files without freezing the application.

---

# 5. COMMIT MANAGEMENT

Implement:

- Create commit.
- Amend previous commit.
- Commit selected staged changes.
- Commit message editor.
- Conventional Commit helper.
- Commit templates.
- Commit history.
- Search commit messages.
- Filter commits by author.
- Filter commits by date.
- Filter commits by branch.
- Copy commit hash.
- View commit details.
- View commit file changes.
- Compare commits.
- Revert commit.
- Reset repository.
- Create tag from commit.

Commit message helper:

Types:
- feat
- fix
- refactor
- perf
- test
- docs
- build
- ci
- chore
- security

Allow custom commit templates.

Do not automatically create commits without explicit developer action.

---

# 6. VISUAL COMMIT GRAPH

Build an interactive Git history graph.

Requirements:

- Display commit nodes.
- Display parent-child relationships.
- Display merge commits.
- Display branch labels.
- Display tags.
- Display HEAD.
- Display remote tracking branches.
- Highlight current branch.
- Support pagination or incremental history loading.
- Support commit search.
- Support author filtering.
- Support date filtering.
- Support branch filtering.

Selecting a commit must display:

- Full hash.
- Short hash.
- Commit message.
- Author.
- Author date.
- Committer.
- Committer date.
- Parent commits.
- Changed files.
- Insertions.
- Deletions.

Clicking a file must open the corresponding commit diff.

Do not assume commit graph topology can be derived only from branch names.

Use actual commit parent relationships.

---

# 7. BRANCH MANAGEMENT

Implement:

- Create branch.
- Checkout branch.
- Rename branch.
- Delete local branch.
- Delete remote branch.
- Compare branches.
- Merge branches.
- Rebase branches.
- Set upstream.
- Track remote branches.
- Show ahead/behind counts.
- Search branches.
- Sort branches.

Show clear indicators for:

- Current branch.
- Local branch.
- Remote branch.
- Branch with uncommitted changes.
- Branch with upstream.
- Branch without upstream.

Before switching branches, detect potentially conflicting uncommitted changes.

Never silently overwrite working tree changes.

---

# 8. REMOTE MANAGEMENT

Implement:

- Add remote.
- Edit remote.
- Remove remote.
- Fetch.
- Pull.
- Push.
- Push new branch.
- Set upstream.
- Prune remote branches.
- View remote branches.
- View remote URLs.
- Multiple remote support.

Support:

- HTTPS.
- SSH.

Authentication requirements:

- Use SSH agent where available.
- Support existing SSH configuration.
- Support credential helpers.
- Use secure operating-system credential storage for application-managed credentials.
- Never save passwords in plaintext.
- Never expose credentials in logs.

Show:

- Fetch progress.
- Push progress.
- Pull progress.
- Network errors.
- Authentication errors.
- Rejected push errors.
- Non-fast-forward errors.

Do not automatically force push.

Force push must be an advanced, explicitly confirmed operation.

---

# 9. MERGE & REBASE

Implement:

- Merge branch.
- Rebase branch.
- Abort merge.
- Abort rebase.
- Continue merge.
- Continue rebase.
- Skip current rebase commit where appropriate.
- Fast-forward merge.
- No-fast-forward merge.

Display operation progress and conflict status.

Before dangerous operations, explain the potential impact.

Never automatically resolve conflicts without explicit user approval.

---

# 10. CONFLICT RESOLUTION CENTER

Build a visual merge conflict resolver.

Requirements:

- Detect conflicted files.
- List conflict markers.
- Three-way comparison.
- Base.
- Ours.
- Theirs.
- Result editor.

Actions:

- Accept Ours.
- Accept Theirs.
- Accept Both where applicable.
- Edit manually.
- Save resolved file.
- Mark as resolved.

After all conflicts are resolved:

- Continue merge.
- Continue rebase.
- Abort operation.

Preserve the original content and never silently replace files.

Include tests for common conflict scenarios.

---

# 11. STASH MANAGER

Implement:

- Create stash.
- Stash with message.
- Include untracked files option.
- View stash list.
- Preview stash diff.
- Apply stash.
- Pop stash.
- Delete stash.
- Rename/display stash description.

Show clear confirmation before deleting a stash.

---

# 12. CHERRY-PICK & REVERT

Implement:

- Cherry-pick selected commit.
- Cherry-pick multiple commits.
- Abort cherry-pick.
- Continue cherry-pick.
- Revert selected commit.
- View operation status.

Handle conflicts safely.

Show clear warnings before applying changes.

---

# 13. ADVANCED GIT UTILITIES

Prepare modular implementations for:

- Interactive rebase.
- Squash commits.
- Reword commit.
- Drop commit.
- Reorder commits.
- Git blame.
- File history.
- Tag manager.
- Annotated tags.
- Lightweight tags.
- Gitignore generator.
- Git attributes viewer/editor.
- Git configuration viewer.
- Git hooks viewer.
- Submodule manager.
- Worktree manager.

Implement advanced functions incrementally.

Do not sacrifice stability of core Git operations.

---

# 14. GIT TERMINAL

Provide an optional integrated terminal for developers.

Requirements:

- Terminal session per repository.
- Configurable shell.
- Working directory follows selected repository.
- Support standard terminal interactions.
- Display command execution status.
- Support keyboard shortcuts.

Keep terminal execution isolated from the Git service layer.

Never execute commands automatically.

The terminal must be clearly identified as a direct shell environment.

---

# 15. DEVELOPER PRODUCTIVITY INTEGRATION

This is the most important differentiating feature.

Connect Git Client activity with the existing Daily Report Engine.

Capture relevant events:

- Commit created.
- Commit amended.
- Branch created.
- Branch merged.
- Branch rebased.
- Pull completed.
- Push completed.
- Cherry-pick completed.
- Revert completed.
- Stash created.
- Stash applied.
- Conflict resolved.

Store event metadata without unnecessarily duplicating Git data.

Use Git commit history as the primary source of reportable completed work.

Git UI events are supporting evidence and must not automatically be interpreted as completed business tasks.

For example:

A successful push is not a separate development accomplishment.

A branch checkout is not necessarily reportable work.

Do not count the same commit multiple times because it appears on multiple branches.

---

# 16. DAILY REPORT INTELLIGENCE

Enhance the AI report generator.

Allow users to select:

- All repositories.
- Selected repositories.
- Selected branches.
- Custom date range.
- Author.
- Commit categories.
- Include or exclude merge commits.
- Include or exclude uncommitted activities.
- Include manually added activities.

AI must group related commits into coherent tasks.

Support grouping by:

- Project.
- Task ID.
- Commit message.
- Time period.
- Activity category.

Detect issue identifiers in commit messages.

Examples:

- BILLER-123
- APP-456
- DEV-789

Allow manual mapping between commits and tasks.

Each report activity should retain its source references:

- Repository.
- Commit hash.
- Commit message.
- Changed files.
- Source type.
- Date.

Clicking an activity in a report should allow the user to inspect its source commits.

Report edits must never modify Git history.

---

# 17. GIT ACTIVITY TIMELINE

Create a unified developer activity timeline.

Combine:

- Git commits.
- Branch operations.
- Merge operations.
- Pull/push events.
- Manual activities.
- Future external integrations.

Clearly identify the origin of each activity.

Support filtering by date, project, activity type, and source.

Avoid presenting Git operations as proof of work duration.

Do not calculate actual working hours from commit timestamps.

---

# 18. KEYBOARD SHORTCUTS

Implement configurable keyboard shortcuts.

Suggested defaults:

- Cmd/Ctrl + O: Open repository.
- Cmd/Ctrl + Shift + O: Clone repository.
- Cmd/Ctrl + K: Quick repository switcher.
- Cmd/Ctrl + Enter: Commit staged changes.
- Cmd/Ctrl + Shift + F: Search files or history.
- Cmd/Ctrl + 1: Changes.
- Cmd/Ctrl + 2: History.
- Cmd/Ctrl + 3: Branches.
- Cmd/Ctrl + 4: Daily Reports.
- Cmd/Ctrl + Shift + P: Command palette.

Respect platform-specific conventions.

---

# 19. PERFORMANCE & RELIABILITY

Implement:

- Incremental Git history loading.
- Efficient commit graph rendering.
- Repository-level caching.
- Background operations.
- Operation cancellation where safe.
- Debounced search.
- Virtualized file lists.
- Virtualized commit lists.
- Efficient diff rendering.
- Large repository support.
- Memory-efficient data handling.

Do not load an entire repository history into frontend memory.

A failure in one repository must not crash other repository sessions.

---

# 20. SECURITY & DATA SAFETY

All Git operations must follow safe execution rules.

High-risk operations require explicit confirmation:

- Hard reset.
- Clean.
- Force push.
- Delete branch.
- Delete tag.
- Discard changes.
- Drop commits.
- Rewrite history.
- Delete stash.
- Abort operations.

Provide understandable warnings.

Never:
- Automatically delete user files.
- Automatically overwrite working tree content.
- Automatically force push.
- Automatically amend commits.
- Automatically rewrite Git history.
- Automatically resolve conflicts without approval.

Implement operation audit history for destructive actions.

Keep credentials protected.

Do not upload source code or diffs to AI providers without explicit consent.

---

# 21. UPDATED APPLICATION NAVIGATION

Main navigation:

1. Dashboard.
2. Repositories.
3. Git Workspace.
4. Commit History.
5. Daily Reports.
6. Integrations.
7. Settings.

Repository workspace tabs:

- Overview.
- Changes.
- History.
- Branches.
- Remotes.
- Stashes.
- Tags.

Daily Report navigation must remain directly accessible from the main sidebar.

---

# 22. IMPLEMENTATION PRIORITY

Implement in the following order.

PHASE A — GIT FOUNDATION
- Git executable detection.
- Repository discovery.
- Repository management.
- Clone repository.
- Git status.
- Current branch.
- Remote information.

PHASE B — DAILY GIT WORKFLOW
- Changes panel.
- Staging.
- Unstaging.
- Diff viewer.
- Commit.
- Commit history.
- Branch management.
- Fetch, pull, push.

PHASE C — VISUAL GIT
- Commit graph.
- Commit details.
- File history.
- Branch visualization.
- Commit comparison.
- Search and filters.

PHASE D — ADVANCED OPERATIONS
- Stash.
- Cherry-pick.
- Revert.
- Merge.
- Rebase.
- Conflict resolver.
- Tags.
- Worktrees.

PHASE E — PRODUCTIVITY INTELLIGENCE
- Git activity timeline.
- Daily report integration.
- AI commit grouping.
- Task ID mapping.
- Report source tracing.

PHASE F — ADVANCED ECOSYSTEM
- GitHub/GitLab integration.
- Pull request overview.
- Issue tracking.
- Jira.
- Notion.
- External productivity integrations.

---

# 23. ACCEPTANCE CRITERIA

The Git Client extension is complete only when:

1. Users can manage multiple local repositories.
2. Users can clone and open repositories.
3. Users can inspect repository changes.
4. Users can stage and unstage files.
5. Users can view unified and side-by-side diffs.
6. Users can create commits.
7. Users can inspect visual commit history.
8. Users can manage local and remote branches.
9. Users can fetch, pull, and push.
10. Users can compare commits and branches.
11. Users can manage stashes.
12. Users can safely resolve merge conflicts.
13. Users can search commit history.
14. Git operations do not freeze the UI.
15. Destructive operations are protected.
16. Git credentials are not exposed.
17. Existing Daily Report functionality remains operational.
18. Git activity can be traced back to report entries.
19. The application builds and passes automated tests.

---

# 24. CODING AGENT EXECUTION INSTRUCTIONS

Before implementation:

1. Inspect the existing DevReport codebase.
2. Understand the current architecture.
3. Preserve all existing functionality.
4. Identify reusable Git scanning services.
5. Avoid duplicating existing Git logic.
6. Design the Git service abstraction.
7. Define frontend/backend contracts.
8. Prepare migration strategy if database changes are needed.

Do not rewrite the application from scratch.

Do not replace existing report functionality.

Implement the Git Client as an integrated module.

Work phase by phase.

At the end of each phase:
- Run automated tests.
- Verify actual Git operations using temporary test repositories.
- Test normal and error scenarios.
- Verify user data safety.
- Verify UI responsiveness.
- Document implemented features.

START WITH PHASE A — GIT FOUNDATION.

Build actual working Git functionality before implementing visual mockups or advanced features.