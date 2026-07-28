# Optional Daily Task Time Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let daily tasks optionally carry a specific `HH:mm` time that can be selected during creation, edited or cleared later, and shown in calendar task summaries.

**Architecture:** Keep time as an optional field on the existing daily task payload. Add a schema-v2 nullable SQLite column so existing rows remain all-day tasks, centralize validation and chronological display sorting in a small data helper, and thread one update callback through the existing calendar/day-inspector components.

**Tech Stack:** React 19, Tauri 2, Rust, rusqlite, CSS.

---

### Task 1: Add task-time data rules

**Files:**
- Create: `src/data/taskTime.js`
- Create: `src/data/taskTime.test.js`

**Steps:**
1. Accept only zero-padded 24-hour `HH:mm` values.
2. Provide stable display sorting: timed tasks first chronologically, untimed tasks afterward.
3. Cover valid, invalid, equal-time, and untimed ordering cases.

### Task 2: Persist optional time without breaking existing data

**Files:**
- Modify: `src-tauri/src/database.rs`

**Steps:**
1. Raise the database schema version from 1 to 2.
2. Add a nullable `scheduled_time` column in a forward-only migration.
3. Serialize the column as the optional task payload field `time`.
4. Preserve `None` for quick capture and every existing task.

### Task 3: Add creation and editing interactions

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/styles.css`

**Steps:**
1. Add a compact clock control beside the daily task composer.
2. Submit the selected time together with the title, then reset the composer.
3. Show a compact time control in daily task rows so the time can be changed or cleared.
4. Keep single-click title expansion and double-click editing unchanged.

### Task 4: Display and order timed tasks

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/styles.css`

**Steps:**
1. Sort right-inspector, overdue, list, month, and week task collections for display.
2. Show `HH:mm` before the task title in task rows and calendar cells.
3. Leave year-view counts unchanged.

### Task 5: Record the product rule and release version

**Files:**
- Modify: `AGENTS.md`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `src-tauri/Cargo.toml`
- Modify: `src-tauri/Cargo.lock`
- Modify: `src-tauri/tauri.conf.json`

**Steps:**
1. Record optional daily task time as a durable design rule.
2. Raise every application version declaration from `0.6.6` to `0.6.7`.

**Execution note:** This directory is not a Git repository, so worktree and commit steps are not applicable. The user requested implementation without local verification.
