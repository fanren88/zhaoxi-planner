import assert from "node:assert/strict";
import test from "node:test";
import { buildPlannerSearchIndex, searchPlanner } from "./searchIndex.js";

function samplePlanner() {
  return {
    tasksByDate: {
      "2026-09-01": [
        { id: "t-1", title: "Python环境做个正则", completed: false },
        { id: "t-2", title: "Skill问题", completed: true },
      ],
      "2026-09-05": [
        { id: "t-3", title: "写九月第一周回顾", completed: false },
      ],
    },
    plans: {
      week: {
        "2026-W36": {
          periodKey: "2026-W36",
          title: "第 36 周",
          note: "本周聚焦季度目标的准备工作\n次要：整理资料",
          tasks: [{ id: "p-1", title: "周计划任务", completed: false }],
        },
      },
      month: {},
      year: {},
    },
    goals: [
      { id: "g-1", title: "学会正则表达式", status: "active" },
      { id: "g-2", title: "读完一本书", status: "achieved" },
    ],
  };
}

test("builds index entries for day tasks, period tasks, and goals", () => {
  const index = buildPlannerSearchIndex(samplePlanner());
  assert.equal(index.entries.length, 7);
  const dayEntry = index.entries.find((entry) => entry.source.kind === "day");
  assert.equal(dayEntry.source.label, "9月1日 星期二");
  const periodEntry = index.entries.find(
    (entry) => entry.source.kind === "period" && !entry.source.label.includes("备注"),
  );
  assert.equal(periodEntry.source.label, "第 36 周");
  const noteEntry = index.entries.find((entry) => entry.source.label.includes("备注"));
  assert.equal(noteEntry.source.kind, "period");
  assert.equal(noteEntry.source.periodKey, "2026-W36");
  assert.equal(noteEntry.title, "本周聚焦季度目标的准备工作");
  const goalEntry = index.entries.find((entry) => entry.source.kind === "goal");
  assert.equal(goalEntry.resultId, "goal:g-1");
});

test("searches plan note full text and previews the first line", () => {
  const index = buildPlannerSearchIndex(samplePlanner());
  const results = searchPlanner(index, "整理资料");
  assert.equal(results.length, 1);
  assert.equal(results[0].title, "本周聚焦季度目标的准备工作");
  assert.equal(results[0].source.label, "第 36 周 的备注");
  assert.equal(results[0].source.periodKey, "2026-W36");
  assert.equal(results[0].taskId, undefined);
});

test("search matches case-insensitively and trims the query", () => {
  const index = buildPlannerSearchIndex(samplePlanner());
  const results = searchPlanner(index, "  PYTHON ");
  assert.equal(results.length, 1);
  assert.equal(results[0].taskId, "t-1");
  assert.equal(results[0].source.dateKey, "2026-09-01");
  assert.equal(searchPlanner(index, "正则").length, 2);
  assert.equal(searchPlanner(index, "   ").length, 0);
  assert.equal(searchPlanner(index, "").length, 0);
});

test("search lists incomplete entries first and respects the limit", () => {
  const index = buildPlannerSearchIndex({
    tasksByDate: {
      "2026-09-01": [
        { id: "t-1", title: "apple task", completed: true },
        { id: "t-2", title: "banana task", completed: false },
      ],
    },
    plans: {},
    goals: [],
  });
  const results = searchPlanner(index, "task");
  assert.deepEqual(results.map((result) => result.taskId), ["t-2", "t-1"]);
  assert.equal(results[0].completed, false);

  const limited = searchPlanner(index, "task", 1);
  assert.equal(limited.length, 1);
  assert.equal(limited[0].completed, false);
  assert.deepEqual(
    searchPlanner(index, "task", 1),
    searchPlanner(index, "task").slice(0, 1),
  );
});
