import assert from "node:assert/strict";
import test from "node:test";
import {
  createCategoryRecord,
  deleteCategoryRecord,
  getCategoryCompletionStats,
  getCategoryNameError,
  getCategoryReferenceCount,
  renameCategoryRecord,
  setDailyTaskCategory,
} from "./categories.js";

const createdAt = "2026-07-26T08:00:00.000Z";
const fitness = { id: "fitness", name: "健身", createdAt };
const reading = { id: "reading", name: "阅读", createdAt };

test("creates and renames trimmed, unique categories", () => {
  const category = createCategoryRecord([], "  健身  ", "fitness", createdAt);
  assert.deepEqual(category, fitness);
  assert.equal(getCategoryNameError("健身", [fitness]), "已经有同名类别");
  assert.equal(getCategoryNameError("健身", [fitness], "fitness"), "");
  assert.equal(getCategoryNameError("超".repeat(21), []), "类别名称不能超过 20 个字符");
  assert.deepEqual(renameCategoryRecord([fitness], "fitness", "力量训练"), [
    { ...fitness, name: "力量训练" },
  ]);
});

test("only deletes categories that are not referenced by daily tasks", () => {
  const tasksByDate = {
    "2026-07-26": [{
      id: "task-1",
      title: "去健身房",
      completed: false,
      categoryId: "fitness",
    }],
  };
  assert.throws(
    () => deleteCategoryRecord([fitness], tasksByDate, "fitness"),
    /先从相关任务中移除类别/,
  );
  assert.equal(getCategoryReferenceCount(tasksByDate, "fitness"), 1);
  assert.equal(getCategoryReferenceCount(tasksByDate, "reading"), 0);
  assert.deepEqual(deleteCategoryRecord([fitness, reading], tasksByDate, "reading"), [fitness]);
});

test("recurrence rules and inbox tasks also protect referenced categories", () => {
  const categories = [
    { id: "fitness", name: "健身", createdAt: "2026-07-26T08:00:00.000Z" },
  ];
  assert.throws(
    () => deleteCategoryRecord(
      categories,
      {},
      "fitness",
      [{ id: "rule-1", categoryId: "fitness" }],
      [],
    ),
    /先从相关任务中移除类别/,
  );
  assert.throws(
    () => deleteCategoryRecord(
      categories,
      {},
      "fitness",
      [],
      [{ id: "inbox-1", categoryId: "fitness" }],
    ),
    /先从相关任务中移除类别/,
  );
});

test("assigns and clears one category on a daily task", () => {
  const tasks = {
    "2026-07-26": [{ id: "task-1", title: "去健身房", completed: false }],
  };
  const assigned = setDailyTaskCategory(tasks, "2026-07-26", "task-1", "fitness", [fitness]);
  assert.equal(assigned["2026-07-26"][0].categoryId, "fitness");
  const cleared = setDailyTaskCategory(assigned, "2026-07-26", "task-1", "", [fitness]);
  assert.equal("categoryId" in cleared["2026-07-26"][0], false);
  assert.throws(
    () => setDailyTaskCategory(tasks, "2026-07-26", "task-1", "missing", [fitness]),
    /没有找到/,
  );
});

test("counts completed categorized tasks by task date in week, month, year, and all time", () => {
  const tasksByDate = {
    "2025-12-31": [
      { id: "old", title: "跨年训练", completed: true, categoryId: "fitness" },
    ],
    "2026-07-26": [
      { id: "sun", title: "周日训练", completed: true, categoryId: "fitness" },
      { id: "pending", title: "未完成", completed: false, categoryId: "fitness" },
      { id: "plain", title: "无类别", completed: true },
    ],
    "2026-07-27": [
      { id: "mon", title: "周一训练", completed: true, categoryId: "fitness" },
      { id: "read", title: "读书", completed: true, categoryId: "reading" },
    ],
    "2026-08-01": [
      { id: "aug", title: "八月训练", completed: true, categoryId: "fitness" },
    ],
  };
  const anchor = new Date(2026, 6, 29, 12);

  assert.deepEqual(
    getCategoryCompletionStats({ anchor, categories: [fitness, reading], scope: "week", tasksByDate }),
    [
      { categoryId: "fitness", name: "健身", count: 2 },
      { categoryId: "reading", name: "阅读", count: 1 },
    ],
  );
  assert.deepEqual(
    getCategoryCompletionStats({ anchor, categories: [fitness, reading], scope: "month", tasksByDate }),
    [
      { categoryId: "fitness", name: "健身", count: 2 },
      { categoryId: "reading", name: "阅读", count: 1 },
    ],
  );
  assert.equal(
    getCategoryCompletionStats({ anchor, categories: [fitness, reading], scope: "year", tasksByDate })[0].count,
    3,
  );
  assert.equal(
    getCategoryCompletionStats({ anchor, categories: [fitness, reading], scope: "all", tasksByDate })[0].count,
    4,
  );
});
