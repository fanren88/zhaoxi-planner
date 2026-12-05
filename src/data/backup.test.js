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
    recurrenceRules: [],
    inboxTasks: [],
    deletedRecords: [],
    weekReviews: {},
    settings: { accent: "blue", showCompletedTasks: true, showLunarLabels: true, skin: "default", theme: "auto" },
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

test("imports a version 2 backup with empty stage-one collections", () => {
  const oldSnapshot = sampleSnapshot();
  delete oldSnapshot.recurrenceRules;
  delete oldSnapshot.inboxTasks;
  delete oldSnapshot.deletedRecords;
  const parsed = parsePlannerBackup(JSON.stringify({
    format: BACKUP_FORMAT,
    version: 2,
    exportedAt: "2026-07-26T10:00:00.000Z",
    data: oldSnapshot,
  }), sampleSnapshot());

  assert.deepEqual(parsed.snapshot.recurrenceRules, []);
  assert.deepEqual(parsed.snapshot.inboxTasks, []);
  assert.deepEqual(parsed.snapshot.deletedRecords, []);
});

test("rejects dangling category references in version 2 backups", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.dailyTasks["2026-07-26"][0].categoryId = "missing";
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});

test("version 3 backups round-trip priorities across tasks, rules, and inbox", () => {
  const snapshot = sampleSnapshot();
  snapshot.dailyTasks["2026-07-26"][0].priority = "high";
  snapshot.periodPlans.week["2026-W30"].tasks[0].priority = "medium";
  snapshot.recurrenceRules = [{
    id: "rule-1",
    title: "整理计划",
    frequency: "daily",
    weekdays: [],
    startsOn: "2026-07-26",
    materializedThrough: "2026-07-26",
    priority: "low",
  }];
  snapshot.inboxTasks = [{
    id: "inbox-1",
    title: "安排体检",
    createdAt: "2026-07-26T08:00:00.000Z",
    updatedAt: "2026-07-26T08:00:00.000Z",
    priority: "high",
  }];

  const parsed = parsePlannerBackup(serializePlannerBackup(snapshot), snapshot);

  assert.equal(parsed.snapshot.dailyTasks["2026-07-26"][0].priority, "high");
  assert.equal(parsed.snapshot.periodPlans.week["2026-W30"].tasks[0].priority, "medium");
  assert.equal(parsed.snapshot.recurrenceRules[0].priority, "low");
  assert.equal(parsed.snapshot.inboxTasks[0].priority, "high");
});

test("backups reject invalid priority values", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.dailyTasks["2026-07-26"][0].priority = "urgent";
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);

  const inboxBackup = createPlannerBackup(sampleSnapshot());
  inboxBackup.data.inboxTasks = [{
    id: "inbox-1",
    title: "安排体检",
    createdAt: "2026-07-26T08:00:00.000Z",
    updatedAt: "2026-07-26T08:00:00.000Z",
    priority: "none",
  }];
  assert.throws(() => parsePlannerBackup(JSON.stringify(inboxBackup)), /不完整或已经损坏/);
});

test("version 3 backups round-trip backlog notes and target dates", () => {
  const snapshot = sampleSnapshot();
  snapshot.inboxTasks = [{
    id: "inbox-1",
    title: "换雪胎",
    createdAt: "2026-07-26T08:00:00.000Z",
    updatedAt: "2026-07-26T08:00:00.000Z",
    priority: "high",
    note: "入冬前完成，先查胎压",
    targetDate: "2026-11-15",
  }];

  const parsed = parsePlannerBackup(serializePlannerBackup(snapshot), snapshot);
  assert.equal(parsed.snapshot.inboxTasks[0].note, "入冬前完成，先查胎压");
  assert.equal(parsed.snapshot.inboxTasks[0].targetDate, "2026-11-15");
});

test("backups reject invalid backlog fields", () => {
  const badDate = createPlannerBackup(sampleSnapshot());
  badDate.data.inboxTasks = [{
    id: "inbox-1",
    title: "换雪胎",
    createdAt: "2026-07-26T08:00:00.000Z",
    updatedAt: "2026-07-26T08:00:00.000Z",
    targetDate: "2026-11-5",
  }];
  assert.throws(() => parsePlannerBackup(JSON.stringify(badDate)), /不完整或已经损坏/);

  const badNote = createPlannerBackup(sampleSnapshot());
  badNote.data.inboxTasks = [{
    id: "inbox-1",
    title: "换雪胎",
    createdAt: "2026-07-26T08:00:00.000Z",
    updatedAt: "2026-07-26T08:00:00.000Z",
    note: 42,
  }];
  assert.throws(() => parsePlannerBackup(JSON.stringify(badNote)), /不完整或已经损坏/);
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

test("v3 backup rejects recurrence rule missing materializedThrough", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.recurrenceRules = [{
    id: "rule-1",
    title: "去健身房",
    frequency: "weekly",
    weekdays: [1, 3, 5],
    startsOn: "2026-07-26",
    time: "07:00",
  }];
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});

test("v3 backup rejects weekly rule without weekdays", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.recurrenceRules = [{
    id: "rule-1",
    title: "去健身房",
    frequency: "weekly",
    weekdays: [],
    startsOn: "2026-07-26",
    materializedThrough: "2027-07-26",
  }];
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});

test("v3 backup rejects duplicate recurrence rule IDs", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.recurrenceRules = [
    {
      id: "rule-1",
      title: "去健身房",
      frequency: "daily",
      startsOn: "2026-07-26",
      materializedThrough: "2027-07-26",
    },
    {
      id: "rule-1",
      title: "重复 ID",
      frequency: "daily",
      startsOn: "2026-07-27",
      materializedThrough: "2027-07-26",
    },
  ];
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});

test("v3 backup rejects duplicate inbox task IDs", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.inboxTasks = [
    { id: "inbox-1", title: "待安排 1" },
    { id: "inbox-1", title: "重复 ID" },
  ];
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});

test("v3 backup rejects duplicate deleted record IDs", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.deletedRecords = [
    {
      id: "deleted:daily-task:task-1",
      entityType: "daily-task",
      entityId: "task-1",
      deletedAt: "2026-07-26T08:00:00.000Z",
    },
    {
      id: "deleted:daily-task:task-1",
      entityType: "daily-task",
      entityId: "task-1",
      deletedAt: "2026-07-27T08:00:00.000Z",
    },
  ];
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});

test("v3 backup rejects recurrence rule with malformed time", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.recurrenceRules = [{
    id: "rule-1",
    title: "去健身房",
    frequency: "daily",
    startsOn: "2026-07-26",
    time: "25:99",
    materializedThrough: "2027-07-26",
  }];
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});

test("v3 backup rejects recurrence rule with endsOn before startsOn", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.recurrenceRules = [{
    id: "rule-1",
    title: "去健身房",
    frequency: "daily",
    startsOn: "2026-07-26",
    endsOn: "2026-07-25",
    materializedThrough: "2027-07-26",
  }];
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});

test("v3 backup rejects deleted record with unknown entityType", () => {
  const backup = createPlannerBackup(sampleSnapshot());
  backup.data.deletedRecords = [{
    id: "deleted:unknown:x",
    entityType: "unknown",
    entityId: "x",
    deletedAt: "2026-07-26T08:00:00.000Z",
  }];
  assert.throws(() => parsePlannerBackup(JSON.stringify(backup)), /不完整或已经损坏/);
});
