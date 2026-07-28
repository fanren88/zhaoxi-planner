# Weekly Review Statistics Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a clear weekly overview showing combined completed tasks, pending tasks, and completion rate.

**Architecture:** Derive totals inside `ReviewView` from the existing weekly plan and daily task arrays. Render a presentational summary panel above the detailed sections; no persistence or database changes are required.

**Tech Stack:** React 19, CSS, Tauri 2.

---

### Task 1: Derive combined weekly metrics

**Files:**
- Modify: `src/App.jsx`

**Steps:**
1. Sum weekly-plan and daily-task totals.
2. Sum completed counts and derive pending count.
3. Calculate a rounded percentage, returning zero for an empty week.

### Task 2: Render the statistics overview

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/styles.css`

**Steps:**
1. Add a three-column accessible statistics panel below the week heading.
2. Show completed count, pending count, and completion percentage.
3. Add a progress track and the existing category breakdown.
4. Keep the existing detailed task sections unchanged.

### Task 3: Record and release

**Files:**
- Modify: `AGENTS.md`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `src-tauri/Cargo.toml`
- Modify: `src-tauri/Cargo.lock`
- Modify: `src-tauri/tauri.conf.json`

**Steps:**
1. Record the combined weekly-statistics rule.
2. Raise every application version declaration from `0.6.9` to `0.6.10`.

**Execution note:** This directory is not a Git repository, so worktree and commit steps are not applicable. Verification is limited to read-only inspection unless the user asks to run the app.
