<div align="center">
  <img src="./assets/app-icon-rounded.png" width="112" alt="Zhaoxi app icon" />

  # 朝夕 (Zhaoxi)

  A local-first personal planning app for macOS that brings long-term goals, period plans, and daily actions into one coherent set of time views.

  **English** | [简体中文](./README.zh-CN.md)

  ![Version](https://img.shields.io/badge/version-0.31.0-007AFF)
  ![Platform](https://img.shields.io/badge/platform-macOS-111111)
  ![Architecture](https://img.shields.io/badge/architecture-Apple%20Silicon-555555)
  ![Tauri](https://img.shields.io/badge/Tauri-2.11-24C8DB)
  ![React](https://img.shields.io/badge/React-19.2-61DAFB)
</div>

![Zhaoxi calendar interface](./screenshots/long-term-goal-audit-01-calendar.png)

## Download & Installation

The current release is **0.31.0**, for Macs with Apple Silicon (M-series chips).

### System Requirements

- macOS 13 Ventura or later
- Apple Silicon (arm64)
- To use auto-sync, sign in with the same Apple Account on each Mac and enable iCloud Drive

### Installation Steps

1. Go to [GitHub Releases](../../releases/latest) and download the installer named like `朝夕_0.31.0_aarch64.dmg`.
2. Double-click to open the DMG.
3. Drag 朝夕 (Zhaoxi) into the Applications folder.
4. Launch Zhaoxi from Applications.

> [!IMPORTANT]
> The installer is signed with a free Ad-hoc signature and is not notarized by Apple. On first launch, macOS may warn that it cannot verify the developer — this does not mean the download is broken.

If the first launch is blocked:

1. Open Finder and go to Applications.
2. <kbd>Control</kbd>-click (or right-click) 朝夕.
3. Choose **Open**, then confirm with **Open** again in the dialog.
4. If it is still blocked, go to **System Settings → Privacy & Security** and click **Open Anyway** next to the security notice.

Only download installers from this project's GitHub Releases page, and verify them against the SHA-256 checksums provided in the corresponding release.

## Features

- **Multi-view calendar**: Switch between week, month, year, and list views; the list view groups days with tasks by the selected month and toggles between pending and all tasks.
- **Lunar calendar labels**: Each date in the month and week views shows its lunar date, solar term, or traditional festival (including Lunar New Year's Eve and leap months), covering 1900–2100; can be toggled in Settings.
- **Period plans**: Manage weekly, monthly, and yearly plans separately; click a period title to jump via the week calendar, month grid, or year grid, or browse periods that already have content.
- **Long-term goals**: Track directions that are not bound to deadlines, kept separate from the calendar and completion statistics.
- **Daily tasks**: Give each task an optional time and a single category; tasks sort by time automatically and support lightweight editing, completion, deletion, and drag reordering.
- **Task priority**: Flag daily tasks as high, medium, or low priority with color-coded flags; untimed tasks for the day line up by priority, and new occurrences of recurring tasks inherit the rule's priority.
- **Recurring tasks**: Set daily tasks to repeat every day, every weekday, on chosen weekdays, monthly on the same day, or yearly on the same date; click the recurrence tag on a task row to change the pattern and end date for current and future occurrences while past records stay untouched. Each occurrence is an independent task that can be edited, rescheduled, or split into a new series on its own. Months without the target day fall back to the month's last day; Feb 29 falls back to Feb 28 in non-leap years.
- **To-dos**: Capture undated ideas through the global quick capture, collect first and schedule later; the weekly review can pull to-dos into next week's plan in one click, and global search finds them anytime.
- **Task categories**: Create categories like "Workout" or "Reading" on the fly, with a compact entry in Settings for creating, renaming, and managing them in one place.
- **Organizer view**: Handle today's tasks and overdue ones in one place; batch-schedule them to today, tomorrow, or a chosen date, or batch-delete (they go to Recently Deleted and can be restored).
- **Overdue handling**: Explicitly choose to move, complete, delete, or keep past unfinished tasks — nothing silently rolls over to today.
- **Weekly review**: Review the week's plan and daily task details, note highlights, reflections, and a direction for next week, and pull to-dos into next week's plan in one click.
- **Statistics**: View daily-task completion trends, completion rates, and per-category counts for this week, month, year, or all time.
- **macOS reminders**: Register local notifications for timed daily tasks; notification permission and registered IDs stay on your Mac and never enter backups or iCloud.
- **Recently deleted**: Deleted daily tasks, recurring tasks, long-term goals, to-dos, and future recurrence series go to Recently Deleted and stay recoverable for 7 days; lightweight tombstones remain afterwards so older devices cannot resurrect deleted content. Categories do not go to Recently Deleted.
- **Quick capture**: Summon a standalone window above any app with a global shortcut to jot down something for today or a to-do.
- **Global search**: Search daily tasks, to-dos, period plans, and long-term goals by title and note.
- **Local-first**: Desktop data lives in an on-device SQLite database — no account or cloud service required.
- **iCloud auto-sync**: Optionally merge records across Macs signed into the same Apple Account; everything keeps working offline.
- **Safe backups**: Import and export versioned JSON files; importing validates the backup, asks for confirmation, and automatically saves a protective copy of your current data first. Backup and iCloud sync formats are currently v3, compatible with older v1/v2 files.
- **Light & dark appearance**: Choose light, dark, or follow the system theme.
- **Accent colors & skins**: Six accent colors and three full skins, freely combinable with light/dark themes.

## Tech Stack

| Area | Technology |
| --- | --- |
| Desktop framework | Tauri 2 |
| Frontend | React 19, Vite 6 |
| Backend | Rust |
| Local storage | SQLite (rusqlite) |
| Icons | Tabler Icons |
| Tests | Node.js Test Runner, Rust tests |

## Getting Started

### Prerequisites

- macOS 13 or later
- Node.js 18 or later
- Rust 1.77.2 or later
- Xcode Command Line Tools

### Install Dependencies

```bash
npm install
```

### Run the Web Dev Environment

```bash
npm run dev
```

Web mode is handy for quick UI iteration; data is stored in the browser's `localStorage`.

### Run the Desktop App

```bash
npm run desktop:dev
```

Desktop mode launches the full Tauri app with the local SQLite database.

## Building

Build the frontend assets:

```bash
npm run build
```

Produce the macOS `.app` and `.dmg` installers:

```bash
npm run desktop:build
```

The current build uses a free Ad-hoc signature. Artifacts are written to:

```text
src-tauri/target/release/bundle/macos/朝夕.app
src-tauri/target/release/bundle/dmg/朝夕_<version>_aarch64.dmg
```

## Testing

Run the frontend data-logic tests:

```bash
npm test
```

Run the Rust tests:

```bash
cargo test --manifest-path src-tauri/Cargo.toml
```

## Keyboard Shortcuts

| Shortcut | Action | Scope |
| --- | --- | --- |
| <kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>N</kbd> | Open quick capture | Global |
| <kbd>⌘</kbd> <kbd>K</kbd> | Open search | In-app |
| <kbd>⌘</kbd> <kbd>1</kbd> – <kbd>⌘</kbd> <kbd>5</kbd> | Switch week / month / year / list / organizer views | In-app |
| <kbd>⌘</kbd> <kbd>N</kbd> | Focus the task input to create a task | In-app |
| <kbd>⌘</kbd> <kbd>T</kbd> | Jump back to today | In-app |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Move through search results | In-app |
| <kbd>Enter</kbd> | Confirm or save | In-app |
| <kbd>Esc</kbd> | Cancel or close an overlay | In-app |

## Data & Privacy

Zhaoxi takes a local-first approach to your data:

- Desktop data is written to `zhaoxi.sqlite3` inside the app's data directory.
- The database runs with foreign keys, WAL journaling, and atomic transactions.
- Exported backups are portable, versioned JSON files — not database file copies.
- Imports validate the backup and ask for confirmation first, then automatically create a pre-import protective backup.
- The project has no account system of its own and never sends your plans to any project server.
- iCloud auto-sync is off by default; once enabled, sync snapshots live in your own `iCloud Drive/朝夕/朝夕自动同步.json`.

Export a backup regularly via **Settings → Data** and keep it somewhere safe. When moving to a new Mac, enable iCloud auto-sync or manually import a previously exported JSON backup.

## Project Structure

```text
.
├── assets/                 # Static assets such as the app icon
├── docs/plans/             # Product and feature design docs
├── screenshots/            # UI screenshots
├── src/
│   ├── calendar/           # Calendar views (month/week/year/list/organizer)
│   ├── data/               # Data models, persistence, and business logic
│   ├── quick-capture/      # Quick capture window
│   ├── search/             # Global search
│   ├── tasks/              # Task rows and picker components
│   ├── views/              # Plan, review, statistics, and settings views
│   ├── App.jsx             # Main application UI
│   └── styles.css          # Global styles
├── src-tauri/
│   ├── src/                # Tauri, SQLite, and backup logic
│   ├── capabilities/       # Tauri permission config
│   └── tauri.conf.json     # Desktop app config
├── package.json
└── vite.config.mjs
```

## Available Commands

Run all commands from the project root.

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Build the frontend |
| `npm run preview` | Preview the frontend build |
| `npm test` | Run frontend data-logic tests |
| `npm run desktop:dev` | Start Tauri dev mode |
| `npm run desktop:build` | Build the macOS app and installers |
| `npm run tauri -- <command>` | Invoke the Tauri CLI |

## Status

The current version is **0.31.0** and the project is under active development. Data structures, interactions, and packaging may change between versions — export a backup before upgrading.

GitHub Releases currently provide an Apple Silicon build; there is no Intel (x86_64) installer yet. Because the app uses an Ad-hoc signature, the first launch may require the manual confirmation steps above.

## License

No open-source license has been declared for this project yet. All rights reserved by default unless otherwise stated.
