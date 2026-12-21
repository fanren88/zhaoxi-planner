import assert from "node:assert/strict";
import test from "node:test";
import {
  getStatisticsRange,
  getTaskStatistics,
} from "./statistics.js";

const fitness = {
  id: "fitness",
  name: "健身",
  createdAt: "2026-01-01T00:00:00.000Z",
};
const reading = {
  id: "reading",
  name: "阅读",
  createdAt: "2026-01-02T00:00:00.000Z",
};

const tasksByDate = {
  "2025-12-31": [
    { id: "old", title: "跨年训练", completed: true, categoryId: "fitness" },
  ],
  "2026-07-27": [
    { id: "gym-1", title: "去健身房", completed: true, categoryId: "fitness" },
    { id: "book-1", title: "读书", completed: true, categoryId: "reading" },
  ],
  "2026-07-28": [
    { id: "gym-2", title: "力量训练", completed: false, categoryId: "fitness" },
    { id: "plain", title: "无类别任务", completed: false },
  ],
  "2026-07-29": [
    { id: "gym-3", title: "慢跑", completed: true, categoryId: "fitness" },
  ],
  "2026-08-01": [
    { id: "future", title: "未来任务", completed: false, categoryId: "fitness" },
  ],
};

test("builds human-readable week, month, year, and all-time ranges", () => {
  const anchor = new Date(2026, 6, 29, 12);
  assert.equal(getStatisticsRange("week", anchor).label, "2026年7月27日—8月2日");
  assert.equal(getStatisticsRange("month", anchor).label, "2026年7月");
  assert.equal(getStatisticsRange("year", anchor).label, "2026年");
  assert.equal(getStatisticsRange("all", anchor).label, "全部记录");
});

test("compares the selected period with the previous one", () => {
  const result = getTaskStatistics({
    anchor: new Date(2026, 6, 29, 12),
    categories: [fitness, reading],
    scope: "week",
    tasksByDate,
    today: new Date(2026, 6, 29, 12),
  });

  assert.deepEqual(result.previous, {
    completed: 0,
    pending: 0,
    total: 0,
    completionRate: 0,
  });

  const monthResult = getTaskStatistics({
    anchor: new Date(2026, 6, 29, 12),
    categories: [fitness, reading],
    scope: "month",
    tasksByDate,
    today: new Date(2026, 7, 31, 12),
  });

  assert.deepEqual(monthResult.summary, {
    completed: 3,
    pending: 2,
    total: 5,
    completionRate: 60,
  });
  // The month before the selected July window (June 2026) has no task data.
  assert.deepEqual(monthResult.previous, {
    completed: 0,
    pending: 0,
    total: 0,
    completionRate: 0,
  });

  // Anchor on the week right after the 2025-12-31 task: that task lands in the
  // previous week window and only there.
  const afterNewYearWeek = getTaskStatistics({
    anchor: new Date(2026, 0, 7, 12),
    categories: [fitness, reading],
    scope: "week",
    tasksByDate,
    today: new Date(2026, 7, 31, 12),
  });
  assert.equal(afterNewYearWeek.previous.completed, 1);
  assert.equal(afterNewYearWeek.previous.total, 1);
  assert.equal(afterNewYearWeek.previous.completionRate, 100);

  const allResult = getTaskStatistics({
    anchor: new Date(2026, 6, 29, 12),
    categories: [fitness, reading],
    scope: "all",
    tasksByDate,
    today: new Date(2026, 7, 31, 12),
  });

  // The all-time scope has no previous period; its comparison object is a zero summary.
  assert.deepEqual(allResult.previous, {
    completed: 0,
    pending: 0,
    total: 0,
    completionRate: 0,
  });
});

test("summarizes daily tasks and excludes dates after today", () => {
  const result = getTaskStatistics({
    anchor: new Date(2026, 6, 29, 12),
    categories: [fitness, reading],
    scope: "week",
    tasksByDate,
    today: new Date(2026, 6, 29, 12),
  });

  assert.deepEqual(result.summary, {
    completed: 3,
    pending: 2,
    total: 5,
    completionRate: 60,
  });
  assert.deepEqual(
    result.trend.slice(0, 3).map(({ completed, pending, shortLabel, total }) => ({
      completed,
      pending,
      shortLabel,
      total,
    })),
    [
      { completed: 2, pending: 0, shortLabel: "一", total: 2 },
      { completed: 0, pending: 2, shortLabel: "二", total: 2 },
      { completed: 1, pending: 0, shortLabel: "三", total: 1 },
    ],
  );
});

test("ranks category results by completed count and keeps completion rate", () => {
  const result = getTaskStatistics({
    anchor: new Date(2026, 6, 29, 12),
    categories: [fitness, reading],
    scope: "month",
    tasksByDate,
    today: new Date(2026, 6, 29, 12),
  });

  assert.deepEqual(result.categories, [
    {
      categoryId: "fitness",
      name: "健身",
      completed: 2,
      total: 3,
      completionRate: 67,
    },
    {
      categoryId: "reading",
      name: "阅读",
      completed: 1,
      total: 1,
      completionRate: 100,
    },
  ]);
  assert.equal(result.trend[26].shortLabel, "27");
  assert.equal(result.trend[27].shortLabel, "28");
  assert.equal(result.trend[28].shortLabel, "29");
});

test("groups yearly trend by month and all-time trend by recorded year", () => {
  const anchor = new Date(2026, 6, 29, 12);
  const year = getTaskStatistics({
    anchor,
    categories: [fitness, reading],
    scope: "year",
    tasksByDate,
    today: anchor,
  });
  assert.equal(year.trend.length, 12);
  assert.deepEqual(
    year.trend[6],
    {
      key: "2026-07",
      label: "7月",
      shortLabel: "7",
      completed: 3,
      pending: 2,
      total: 5,
    },
  );

  const all = getTaskStatistics({
    anchor,
    categories: [fitness, reading],
    scope: "all",
    tasksByDate,
    today: anchor,
  });
  assert.deepEqual(all.trend.map((bucket) => bucket.key), ["2025", "2026"]);
  assert.deepEqual(all.trend.map((bucket) => bucket.completed), [1, 3]);
});
