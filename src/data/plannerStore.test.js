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
