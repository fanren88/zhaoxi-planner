# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

## Selected product direction

- Visual source of truth: `references/selected-design.png` (the first image from the 2026-07-19 Things-inspired ideation set).
- Keep four main work destinations in the sidebar: 日历、计划、回顾、统计. 日计划 is edited from the selected date in 日历; 周、月、年 live inside 计划; 设置 remains a utility destination anchored at the bottom.
- Keep the “今天” control in the calendar header as a date shortcut, not a standalone destination.
- The calendar month title opens a direct year/month picker; nearby months still use the arrow controls.
- Calendar supports 周/月/年/列表 display modes inside the same page, following the information hierarchy described in the Dida calendar help page. These modes aggregate daily tasks and remain distinct from 周/月/年计划 records under 计划.
- Calendar 列表 is a month-scoped agenda, not an all-time archive: show only non-empty dates from the selected month, default to 未完成, and provide a local 未完成 / 全部 switch. Keep history-oriented exploration in 回顾、统计 and search.
- Preserve the warm paper palette and the visual discipline of Things: quiet sidebar, lightweight rows, restrained controls, generous whitespace, and minimal color.

## Latest visual direction — 2026-07-21

- The user explicitly selected the Apple Liquid Glass design system for the product UI. This supersedes the earlier warm-paper palette while retaining the quiet sidebar, lightweight rows, generous whitespace, and minimal color.
- Use a cool `#f5f5f7` ground, solid white unified work surfaces, hairline dividers, system SF / PingFang typography, and Apple blue as the only primary accent.
- Reserve backdrop blur for overlapping chrome and popovers; calendar cells, task lists, and plan content remain solid surfaces.
- The calendar opens a persistent day inspector on the right. July 19, 2026 is the reference selected state.
- Daily task capture submits on Enter while preserving the add button as a pointer-friendly fallback.
- Task composers use a compact inline add control; avoid oversized floating add buttons. Clicking the control focuses an empty composer or submits a populated one.
- The day inspector does not include a quick-note or “随手记” field.
- Task titles in the calendar day inspector stay on one line by default; clicking the title toggles an inline full-text expansion, and double-clicking keeps the existing edit interaction.
- Daily tasks may optionally include a specific `HH:mm` time. The composer exposes a compact clock control; time can be changed or cleared after creation; timed tasks display before untimed tasks in chronological order in the day inspector and calendar summaries.
- Specific-time controls use one shared scrollable picker with 30-minute options, highlight the selected row, open near the selected/current time, and retain a direct `HH:mm` editor plus clear action for arbitrary minute values.
- Date and time popovers dismiss when the user clicks outside them or presses `Esc`; inside interactions and trigger clicks must remain usable.
- Rescheduling uses a top-level anchored popover so overdue-list scrolling never clips or enlarges it. Its main menu keeps time as a compact summary row; a secondary flyout shows only five nearby half-hour choices in a two-column layout plus direct `HH:mm` input and clear.
- On macOS, closing the main window saves and hides it rather than destroying it. Clicking the Dock icon must unminimize, show, and focus the existing main window even if the hidden quick-capture window keeps the process alive.
- The calendar day inspector is expanded by default and can be collapsed for the current app session. Its header owns the collapse control; while collapsed, the calendar spans the released column and exposes a restore control in the calendar header. Do not persist this state.
- Non-calendar focus pages such as 计划、回顾、设置 use a two-column app shell: the white work surface fills all space to the right of navigation, while inner reading content keeps its restrained maximum width.
- Daily tasks may optionally have one user-created category. Category names are trimmed, unique, and at most 20 characters; categories can be renamed, and can only be deleted when no daily task references them. Do not add categories to period-plan tasks or long-term goals.
- Keep task-category settings compact regardless of category count: the general settings page shows one summary row, while creation, renaming and deletion live in a fixed-height management dialog with an independently scrollable list. Do not stack every category directly into the settings page.
- Weekly review is not a statistics surface. It shows weekly-plan and daily-task details plus written reflection only; do not repeat counts, completion rates, progress bars or charts that belong in 统计.
- The standalone 统计 destination analyzes daily tasks only, with 本周 / 本月 / 今年 / 全部 ranges. Use one unified summary panel, a blue-and-grey stacked column trend, and a hairline-separated horizontal category ranking. Attribute results to the task's own date, exclude future task dates, derive everything live, and do not persist aggregates or add duration statistics until task time ranges are explicitly introduced. Do not use a pie chart in the first version.
- Past incomplete daily tasks appear as a quiet, non-blocking “有 N 项待整理” entry in Today. Users explicitly move, complete, delete, or keep each task on its original date; keeping it marks that item reviewed so it does not nag again. Never auto-roll unfinished tasks forward, and make bulk moves undoable.
- Long-term goals live inside 计划 as a new “长期” tab alongside 周、月、年, without adding another primary sidebar destination. A long-term goal has no required deadline, stays independent from period plans, and does not appear in the calendar or review statistics. Keep this surface as simple as a task list: title only, a checkbox toggles achieved/not achieved, and the usual lightweight edit, reorder, and delete behaviors remain available. Do not add background notes, status filters, archive flows, automatic decomposition, scheduling, progress scoring, streaks, or overdue pressure.
- Hide the passive “已保存” indicator throughout the app. Only show save feedback while loading or saving, or when a failure needs the user’s attention.
- Data portability lives in 设置 → 数据. Export a versioned JSON backup instead of copying the live SQLite database. Import must validate the backup, require confirmation, automatically save a protection backup of current data, and only then replace the local snapshot.
- iCloud automatic sync is an opt-in, macOS-only layer above the local database in 设置 → 数据. Keep offline use fully functional, store a versioned snapshot at `iCloud Drive/朝夕/朝夕自动同步.json`, sync after local saves and on a 30-second/focus/online cadence, and use a persisted three-way merge baseline so independent edits and deletions from two Macs are combined before any same-field conflict falls back to the newer edit.
- The iCloud control must expose live, plain-language states for checking, syncing, last successful sync time, offline operation, failure, and retry. Offline edits stay local and automatically resume syncing when connectivity returns; failures keep a visible manual retry action.
- GitHub Releases use the free macOS distribution path for now: build DMGs with Tauri's Ad-hoc signing identity (`-`). Do not assume Apple Developer signing or notarization credentials are available; release notes must tell users to right-click the app and choose Open on first launch if Gatekeeper blocks it.
- Increment the application version whenever a new feature is added, and keep all version declarations in sync.
