import assert from "node:assert/strict";
import test from "node:test";
import {
  BACKUP_FORMAT,
  createPlannerBackup,
  parsePlannerBackup,
  plannerBackupFileName,
  serializePlannerBackup,
  summarizePlannerSnapshot,
} from "./backup.js";

function sampleSnapshot() {
  return {
    categories: [{
      id: "work",
      name: "工作",
      createdAt: "2026-07-26T08:00:00.000Z",
    }],
    dailyTasks: {
      "2026-07-26": [{
        id: "day-1",
        title: "整理计划",
        completed: false,
        categoryId: "work",
      }],
    },
    dailyNotes: { "2026-07-26": "保持简单。" },
    periodPlans: {
      week: {
        "2026-W30": {
          periodKey: "2026-W30",
          note: "",
          tasks: [{ id: "week-1", title: "完成备份", completed: true }],
        },
      },
      month: {},
      year: {},
    },
    goals: [{
      id: "goal-1",
      title: "写一本书",
      note: "",
      status: "active",
      createdAt: "2026-07-26T08:00:00.000Z",
      updatedAt: "2026-07-26T08:00:00.000Z",
    }],
    weekReviews: {},
    settings: { showCompletedTasks: true, theme: "auto" },
  };
}

test("creates and parses a versioned planner backup", () => {
  const snapshot = sampleSnapshot();
  const exportedAt = "2026-07-26T10:00:00.000Z";
  const contents = serializePlannerBackup(snapshot, exportedAt);
  const parsed = parsePlannerBackup(contents, snapshot);

  assert.equal(parsed.backup.format, BACKUP_FORMAT);
  assert.equal(parsed.backup.exportedAt, exportedAt);
  assert.deepEqual(parsed.snapshot, snapshot);
});

test("rejects unrelated, malformed, and future backup files", () => {
  assert.throws(() => parsePlannerBackup("{broken"), /不是有效/);
  assert.throws(() => parsePlannerBackup(JSON.stringify({ format: "other" })), /不是朝夕备份/);

  const future = createPlannerBackup(sampleSnapshot());
  future.version = 99;
  assert.throws(() => parsePlannerBackup(JSON.stringify(future)), /更新版本/);
});

test("rejects backups with damaged planner data", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.dailyTasks["2026-07-26"][0].title = "";
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});

test("imports a version 1 backup with an empty category list", () => {
  const oldSnapshot = sampleSnapshot();
  delete oldSnapshot.categories;
  delete oldSnapshot.dailyTasks["2026-07-26"][0].categoryId;
  const oldBackup = {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: "2026-07-26T10:00:00.000Z",
    data: oldSnapshot,
  };
  const parsed = parsePlannerBackup(JSON.stringify(oldBackup), sampleSnapshot());

  assert.deepEqual(parsed.snapshot.categories, []);
});

test("rejects dangling category references in version 2 backups", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.dailyTasks["2026-07-26"][0].categoryId = "missing";
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});

test("builds a readable file name and summary", () => {
  assert.equal(
    plannerBackupFileName(new Date(2026, 6, 26, 12)),
    "朝夕备份-2026-07-26.json",
  );
  assert.deepEqual(summarizePlannerSnapshot(sampleSnapshot()), {
    goalCount: 1,
    taskCount: 2,
  });
});
