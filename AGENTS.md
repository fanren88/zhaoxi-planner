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
- Week, month, and year plan headings are direct period selectors. Week uses a month calendar with clickable week rows, month uses a twelve-month grid, and year uses a twelve-year grid. Keep adjacent arrows and the current-period shortcut, and provide an “已有计划” directory without expanding every plan body on the main page.
- Preserve the warm paper palette and the visual discipline of Things: quiet sidebar, lightweight rows, restrained controls, generous whitespace, and minimal color.

## Latest visual direction — 2026-07-21

- The user explicitly selected the Apple Liquid Glass design system for the product UI. This supersedes the earlier warm-paper palette while retaining the quiet sidebar, lightweight rows, generous whitespace, and minimal color.
- Use a cool `#f5f5f7` ground, solid white unified work surfaces, hairline dividers, system SF / PingFang typography, and Apple blue as the only primary accent.
- Reserve backdrop blur for overlapping chrome and popovers; calendar cells, task lists, and plan content remain solid surfaces.
- The calendar opens a persistent day inspector on the right. July 19, 2026 is the reference selected state.
- Daily task capture submits on Enter while preserving the add button as a pointer-friendly fallback.
- Task composers use a compact inline add control; avoid oversized floating add buttons. Clicking the control focuses an empty composer or submits a populated one.
- The day inspector does not include a quick-note or “随手记” field.
- Task titles wrap to as many lines as they need in every task list (day inspector, organizer, list view, plan rows); there is no one-line truncation or click-to-expand. Clicking a title starts editing. The dense month/week calendar cells keep their compact one-line summaries.
- The hover action overlay swaps with the row's trailing metadata instead of covering it: at rest the category chip, priority flag, and recurrence label show what a task carries; on hover those inline chips fade out and the overlay's icons (category, priority, reschedule, delete — category and priority always present, not only when unset) fade in over the same right edge. The recurrence label lives inside the overlay so it stays clickable.
- Daily tasks may optionally include a specific `HH:mm` time. The composer exposes a compact clock control; time can be changed or cleared after creation; timed tasks display before untimed tasks in chronological order in the day inspector and calendar summaries.
- Specific-time controls for new and existing tasks use one shared top-level popover containing all 48 half-hour points in a vertically scrollable list. Highlight the selected row, open the list near the selected/current time, and retain a direct `HH:mm` editor plus clear action for arbitrary minute values. Anchor it within the day inspector and flip above the trigger when needed so it never sits underneath or is clipped by the calendar surface.
- When a task has no time yet, the time picker previews the current time rounded up to the next half hour in both the highlighted option and direct input (for example, 13:23 → 13:30). Treat it as a suggestion only until the user selects or edits it; opening and dismissing the picker must not silently assign a time.
- Untimed historical tasks reuse the existing “调整日期和时间” calendar action and its “具体时间” drill-in. Do not add a separate clock action beside category, reschedule, and delete because it duplicates the existing entry and crowds task rows.
- Date and time popovers dismiss when the user clicks outside them or presses `Esc`; inside interactions and trigger clicks must remain usable.
- Rescheduling uses a top-level anchored popover so overdue-list scrolling never clips or enlarges it. Its main menu keeps time as a compact summary row; the “具体时间” drill-in uses the same full-day scrollable half-hour list and direct `HH:mm` input as the composer.
- On macOS, closing the main window saves and hides it rather than destroying it. Clicking the Dock icon must unminimize, show, and focus the existing main window even if the hidden quick-capture window keeps the process alive.
- On macOS the whole sidebar is a window-drag surface: window drags start anywhere on its blank areas through a native mouse-down handler (so the trackpad's three-finger drag works), while nav items, the settings button, and the traffic lights are excluded and stay clickable. Tauri's `data-tauri-drag-region` script remains the fallback path.
- The calendar day inspector is expanded by default and can be collapsed for the current app session. Its header owns the collapse control; while collapsed, the calendar spans the released column and exposes a restore control in the calendar header. Do not persist this state.
- Non-calendar focus pages such as 计划、回顾、设置 use a two-column app shell: the white work surface fills all space to the right of navigation, while inner reading content keeps its restrained maximum width.
- Daily tasks may optionally have one user-created category. Category names are trimmed, unique, and at most 20 characters; categories can be renamed, and can only be deleted when no daily task references them. Do not add categories to period-plan tasks or long-term goals.
- Keep task-category settings compact regardless of category count: the general settings page shows one summary row, while creation, renaming and deletion live in a fixed-height management dialog with an independently scrollable list. Do not stack every category directly into the settings page.
- Weekly review is not a statistics surface. It shows weekly-plan and daily-task details plus written reflection only; do not repeat counts, completion rates, progress bars or charts that belong in 统计.
- The standalone 统计 destination analyzes daily tasks only, with 本周 / 本月 / 今年 / 全部 ranges. One unified summary panel whose hero is a large completion-rate ring (Apple Fitness style) flanked by completed/pending/total metrics with 较上期 deltas, a blue-and-grey stacked column trend with hover bubbles and a today marker, and a hairline-separated category ranking with rank badges (the leader's badge is accent-filled). Attribute results to the task's own date, exclude future task dates, derive everything live, and do not persist aggregates or add duration statistics until task time ranges are explicitly introduced. Do not use a pie chart.
- Past incomplete daily tasks appear in the organizer (整理) mode's 过期未完成 section. The organizer supports batch actions on selected rows: move to today, move to tomorrow, move to a chosen date, mark as completed (kept on the original date), and delete (into recently deleted). Groups older than a week collapse behind a “更早的任务 N 项” toggle by default (session state only) and auto-expand when selection or select-all reaches them. When nothing is left to organize, the empty state celebrates: an accent check icon with “整理完成”. Users explicitly move, complete, delete, or keep each task on its original date; keeping it marks that item reviewed so it does not nag again. Never auto-roll unfinished tasks forward, and make bulk moves undoable.
- Long-term goals live inside 计划 as a new “长期” tab alongside 周、月、年, without adding another primary sidebar destination. A long-term goal has no required deadline, stays independent from period plans, and does not appear in the calendar or review statistics. Keep this surface as simple as a task list: title only, a checkbox toggles achieved/not achieved, and the usual lightweight edit, reorder, and delete behaviors remain available. Do not add background notes, status filters, archive flows, automatic decomposition, scheduling, progress scoring, streaks, or overdue pressure.
- Hide the passive “已保存” indicator throughout the app. Only show save feedback while loading or saving, or when a failure needs the user’s attention.
- Data portability lives in 设置 → 数据. Export a versioned JSON backup instead of copying the live SQLite database. Import must validate the backup, require confirmation, automatically save a protection backup of current data, and only then replace the local snapshot.
- iCloud automatic sync is an opt-in, macOS-only layer above the local database in 设置 → 数据. Keep offline use fully functional, store a versioned snapshot at `iCloud Drive/朝夕/朝夕自动同步.json`, sync after local saves and on a 30-second/focus/online cadence, and use a persisted three-way merge baseline so independent edits and deletions from two Macs are combined before any same-field conflict falls back to the newer edit.
- The iCloud control must expose live, plain-language states for checking, syncing, last successful sync time, offline operation, failure, and retry. Offline edits stay local and automatically resume syncing when connectivity returns; failures keep a visible manual retry action.
- GitHub Releases use the free macOS distribution path for now: build DMGs with Tauri's Ad-hoc signing identity (`-`). Do not assume Apple Developer signing or notarization credentials are available; release notes must tell users to right-click the app and choose Open on first launch if Gatekeeper blocks it.
- Increment the application version whenever a new feature is added, and keep all version declarations in sync.

## Durable product constraints (v0.15+)

These rules describe shape-of-product decisions that should not change from one iteration to the next. They are stable across UI redesigns and refactor work.

- Keep four primary navigation destinations: 日历、计划、回顾、统计. Do not add 今天 or 收件箱 as standalone primary destinations.
- Only daily tasks may repeat, carry a category, or fire a system reminder. Week/month/year plan tasks and long-term goals never do.
- Recurrence supports exactly five fixed frequencies: 每天、每个工作日、每周指定一个或多个星期、每月同一天、每年同一月日. Custom intervals are out of scope.
- Recurrence end date is optional and defaults to never. Month-end falls back to the last day of the month when the anchor day is missing; February 29 falls back to February 28 in non-leap years.
- Every recurrence occurrence is an independent daily task. Completing, editing, or deleting one occurrence never affects siblings. "此任务及以后" splits the series by ending the old rule above the boundary and creating a new rule from the chosen date; weekly weekdays shift with the date diff so the moved occurrence remains on the new weekday going forward.
- Existing recurrence schedules are edited from the task row's recurrence label. Schedule and end-date changes always apply from the selected occurrence forward by splitting the series; past occurrences stay untouched.
- Inbox (待安排) tasks have no date. They never appear on the calendar, in overdue review, or in statistics. Scheduling an inbox task keeps its ID so sync never produces parallel inbox + daily copies.
- Recently deleted content is restorable for 7 days. After 7 days, drop the payload and hide the entry but keep the lightweight tombstone so older devices cannot resurrect it. Categories never enter recently deleted.
- Notification preferences and the notification ID registry are device-local state. They never enter backups or iCloud sync. The notification scheduler cancels only IDs it owns; never call `cancelAll()`.
- Backups and iCloud sync envelopes follow `com.zhaoxi.planner.backup` / `com.zhaoxi.planner.icloud-sync` versioning. v3 adds recurrence, inbox, and deleted collections; v1/v2 readers stay compatible.
- Visual language stays Apple Liquid Glass: cool `#f5f5f7` ground, solid white unified work surfaces, hairline dividers, restrained SF/PingFang typography, single Apple blue accent. Frosted glass is reserved for popovers and dialogs only; never apply it to lists, calendar cells, or plan content.
