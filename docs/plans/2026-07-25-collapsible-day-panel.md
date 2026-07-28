# Collapsible Day Panel Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let users collapse the calendar’s right-hand day panel while keeping it expanded by default.

**Architecture:** Store one session-only boolean inside `CalendarView`. Toggle CSS classes on the calendar pane and day panel so the calendar spans both content columns while collapsed, and expose mutually exclusive collapse/expand controls in the panel header and calendar header.

**Tech Stack:** React 19, CSS Grid, Tabler icons, Tauri 2.

---

### Task 1: Add the session-only interaction

**Files:**
- Modify: `src/App.jsx`

**Steps:**
1. Add `dayPanelCollapsed` state with a `false` default.
2. Add a collapse button beside the selected date heading.
3. Add a restore button to the calendar header actions while collapsed.
4. Keep the day panel mounted and toggle its hidden layout class.

### Task 2: Expand and restore the calendar layout

**Files:**
- Modify: `src/styles.css`

**Steps:**
1. Span the collapsed calendar pane from grid column 2 through column 4.
2. Remove the hidden day panel from grid layout.
3. Style the panel-header collapse button with the existing quiet icon-button language.
4. Preserve responsive behavior at the existing `1180px` breakpoint.

### Task 3: Record and release

**Files:**
- Modify: `AGENTS.md`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `src-tauri/Cargo.toml`
- Modify: `src-tauri/Cargo.lock`
- Modify: `src-tauri/tauri.conf.json`

**Steps:**
1. Record the confirmed default-open, session-only collapse behavior.
2. Raise every application version declaration from `0.6.8` to `0.6.9`.

**Execution note:** This directory is not a Git repository, so worktree and commit steps are not applicable. Verification is limited to read-only inspection unless the user asks to run the app.
