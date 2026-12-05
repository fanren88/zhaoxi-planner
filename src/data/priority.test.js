import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizePriority,
  prioritySortRank,
  setDailyTaskPriority,
  setInboxTaskPriority,
  PRIORITY_LABELS,
  PRIORITY_VALUES,
} from "./priority.js";

test("normalizePriority keeps only the three explicit levels", () => {
  assert.equal(normalizePriority("high"), "high");
  assert.equal(normalizePriority("medium"), "medium");
  assert.equal(normalizePriority("low"), "low");
  assert.equal(normalizePriority("none"), undefined);
  assert.equal(normalizePriority("urgent"), undefined);
  assert.equal(normalizePriority(undefined), undefined);
  assert.equal(normalizePriority(""), undefined);
});

test("priority labels cover every value", () => {
  assert.deepEqual(Object.keys(PRIORITY_LABELS), PRIORITY_VALUES);
});

test("prioritySortRank orders high before medium before low before none", () => {
  assert.deepEqual(
    ["low", undefined, "high", "none", "medium"].map(prioritySortRank),
    [2, 3, 0, 3, 1],
  );
});

test("setDailyTaskPriority assigns and clears priority without touching other tasks", () => {
  const tasksByDate = {
    "2026-09-03": [
      { id: "a", title: "任务一", completed: false },
      { id: "b", title: "任务二", completed: false },
    ],
  };

  const assigned = setDailyTaskPriority(tasksByDate, "2026-09-03", "a", "high");
  assert.equal(assigned["2026-09-03"][0].priority, "high");
  assert.equal("priority" in assigned["2026-09-03"][1], false);
  assert.equal("priority" in tasksByDate["2026-09-03"][0], false);

  const cleared = setDailyTaskPriority(assigned, "2026-09-03", "a", undefined);
  assert.equal("priority" in cleared["2026-09-03"][0], false);

  const invalid = setDailyTaskPriority(assigned, "2026-09-03", "a", "urgent");
  assert.equal("priority" in invalid["2026-09-03"][0], false);
});

test("setInboxTaskPriority assigns and clears priority on inbox tasks", () => {
  const inboxTasks = [
    { id: "inbox-1", title: "安排体检", createdAt: "t", updatedAt: "t" },
  ];

  const assigned = setInboxTaskPriority(inboxTasks, "inbox-1", "low");
  assert.equal(assigned[0].priority, "low");

  const cleared = setInboxTaskPriority(assigned, "inbox-1", "");
  assert.equal("priority" in cleared[0], false);
});
