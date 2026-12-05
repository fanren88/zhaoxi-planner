import assert from "node:assert/strict";
import test from "node:test";
import {
  loadInitialPlannerData,
  normalizePeriodPlans,
  normalizePlannerSnapshot,
} from "./plannerStore.js";

test("converts the legacy single-plan shape into period-keyed plans", () => {
  const normalized = normalizePeriodPlans(
    {
      week: {
        periodKey: "2026-W29",
        note: "旧版周计划",
        tasks: [{ id: "week-1", title: "迁移", completed: false }],
      },
    },
    { week: { "2026-W29": {} }, month: {}, year: {} },
  );

  assert.equal(normalized.week["2026-W29"].note, "旧版周计划");
  assert.equal(normalized.week["2026-W29"].tasks.length, 1);
});

test("normalizes categories and clears dangling task references", () => {
  const normalized = normalizePlannerSnapshot({
    categories: [{ id: "fitness", name: " 健身 ", createdAt: "2026-07-26T08:00:00.000Z" }],
    dailyTasks: {
      "2026-07-26": [
        { id: "keep", title: "去健身房", completed: true, categoryId: "fitness" },
        { id: "clear", title: "未知类别", completed: false, categoryId: "missing" },
      ],
    },
  });

  assert.equal(normalized.categories[0].name, "健身");
  assert.equal(normalized.dailyTasks["2026-07-26"][0].categoryId, "fitness");
  assert.equal("categoryId" in normalized.dailyTasks["2026-07-26"][1], false);
});

test("keeps valid task priorities and cleans invalid ones", () => {
  const normalized = normalizePlannerSnapshot({
    dailyTasks: {
      "2026-09-03": [
        { id: "keep", title: "重要", completed: false, priority: "high" },
        { id: "clean", title: "非法", completed: false, priority: "urgent" },
        { id: "unset", title: "未设置", completed: false },
      ],
    },
    inboxTasks: [
      { id: "inbox-1", title: "待安排", priority: "low" },
      { id: "inbox-2", title: "非法待安排", priority: "none" },
    ],
  });

  assert.equal(normalized.dailyTasks["2026-09-03"][0].priority, "high");
  assert.equal("priority" in normalized.dailyTasks["2026-09-03"][1], false);
  assert.equal("priority" in normalized.dailyTasks["2026-09-03"][2], false);
  assert.equal(normalized.inboxTasks[0].priority, "low");
  assert.equal("priority" in normalized.inboxTasks[1], false);
});

test("keeps valid inbox notes and target dates and cleans invalid ones", () => {
  const normalized = normalizePlannerSnapshot({
    inboxTasks: [
      { id: "keep", title: "换雪胎", note: "  入冬前  ", targetDate: "2026-11-15" },
      { id: "clean-note", title: "空备注", note: "   " },
      { id: "clean-date", title: "坏日期", targetDate: "2026-11-5" },
    ],
  });

  assert.equal(normalized.inboxTasks[0].note, "入冬前");
  assert.equal(normalized.inboxTasks[0].targetDate, "2026-11-15");
  assert.equal("note" in normalized.inboxTasks[1], false);
  assert.equal("targetDate" in normalized.inboxTasks[2], false);
});

test("preserves multiple plans for the same period type", () => {
  const normalized = normalizePeriodPlans({
    week: {
      "2026-W29": { note: "上一周", tasks: [] },
      "2026-W30": { note: "这一周", tasks: [] },
    },
  });

  assert.deepEqual(Object.keys(normalized.week), ["2026-W29", "2026-W30"]);
});

test("loads normalized long-term goals from local storage", () => {
  const originalWindow = globalThis.window;
  const stored = new Map([
    ["zhaoxi.goals.v1", JSON.stringify([
      { id: "goal-1", title: "出版一本书", status: "achieved" },
    ])],
  ]);
  globalThis.window = {
    localStorage: {
      getItem: (key) => stored.get(key) ?? null,
    },
  };

  try {
    const snapshot = loadInitialPlannerData({
      dailyTasks: {},
      dailyNotes: {},
      periodPlans: { week: {}, month: {}, year: {} },
      goals: [],
      weekReviews: {},
      settings: {},
    });
    assert.equal(snapshot.goals.length, 1);
    assert.equal(snapshot.goals[0].status, "achieved");
  } finally {
    globalThis.window = originalWindow;
  }
});

test("drops empty daily task arrays so they do not accumulate as keys", () => {
  const normalized = normalizePlannerSnapshot({
    dailyTasks: {
      "2026-07-26": [{ id: "task-1", title: "保留", completed: false }],
      "2026-07-27": [],
      "2026-07-28": [],
    },
  });
  assert.deepEqual(Object.keys(normalized.dailyTasks), ["2026-07-26"]);
});

test("deduplicates recurrence rules with the same ID, keeping the last entry", () => {
  const normalized = normalizePlannerSnapshot({
    recurrenceRules: [
      {
        id: "rule-1",
        title: "旧",
        frequency: "daily",
        startsOn: "2026-07-01",
        materializedThrough: "2026-08-01",
      },
      {
        id: "rule-1",
        title: "新",
        frequency: "daily",
        startsOn: "2026-07-01",
        materializedThrough: "2027-07-01",
      },
    ],
  });
  assert.equal(normalized.recurrenceRules.length, 1);
  assert.equal(normalized.recurrenceRules[0].title, "新");
});

test("deduplicates inbox tasks with the same ID, keeping the first entry", () => {
  const normalized = normalizePlannerSnapshot({
    inboxTasks: [
      { id: "inbox-1", title: "原", createdAt: "2026-07-01T00:00:00.000Z" },
      { id: "inbox-1", title: "重复", createdAt: "2026-07-02T00:00:00.000Z" },
    ],
  });
  assert.equal(normalized.inboxTasks.length, 1);
  assert.equal(normalized.inboxTasks[0].title, "原");
});

test("deduplicates deleted records, preferring a restored entry over a stale tombstone", () => {
  const normalized = normalizePlannerSnapshot({
    deletedRecords: [
      {
        id: "deleted:daily-task:task-1",
        entityType: "daily-task",
        entityId: "task-1",
        title: "任务",
        deletedAt: "2026-07-01T00:00:00.000Z",
      },
      {
        id: "deleted:daily-task:task-1",
        entityType: "daily-task",
        entityId: "task-1",
        title: "任务",
        deletedAt: "2026-07-01T00:00:00.000Z",
        restoredAt: "2026-07-02T00:00:00.000Z",
      },
    ],
    dailyTasks: {
      "2026-07-15": [{ id: "task-1", title: "任务", completed: false }],
    },
  });
  // The restored entry wins, so the task is no longer actively deleted
  assert.equal(normalized.dailyTasks["2026-07-15"].length, 1);
  assert.equal(normalized.deletedRecords[0].restoredAt, "2026-07-02T00:00:00.000Z");
});
