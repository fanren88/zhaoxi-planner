import assert from "node:assert/strict";
import test from "node:test";
import {
  getPendingOverdueGroups,
  keepOverdueTask,
  movePendingOverdueTasks,
  rescheduleDailyTask,
  undoPendingOverdueMove,
} from "./overdueTasks.js";

const TODAY = "2026-07-25";

function fixture() {
  return {
    "2026-07-23": [
      { id: "old", title: "较早任务", completed: false },
      { id: "done", title: "已经完成", completed: true },
    ],
    "2026-07-24": [
      { id: "kept", title: "已决定保留", completed: false, overdueReviewedAt: TODAY },
      { id: "yesterday", title: "昨天任务", completed: false },
    ],
    [TODAY]: [{ id: "today", title: "今天任务", completed: false }],
  };
}

test("pending overdue groups exclude completed and already reviewed tasks", () => {
  const groups = getPendingOverdueGroups(fixture(), TODAY);

  assert.deepEqual(
    groups.map(([dateKey, tasks]) => [dateKey, tasks.map((task) => task.id)]),
    [
      ["2026-07-23", ["old"]],
      ["2026-07-24", ["yesterday"]],
    ],
  );
});

test("keeping an overdue task records the review without moving it", () => {
  const result = keepOverdueTask(fixture(), "2026-07-23", "old", TODAY);

  assert.equal(result["2026-07-23"][0].overdueReviewedAt, TODAY);
  assert.equal(getPendingOverdueGroups(result, TODAY).length, 1);
});

test("rescheduling clears the previous overdue review state", () => {
  const result = rescheduleDailyTask(fixture(), "2026-07-24", "kept", "2026-07-26");

  assert.equal(result["2026-07-24"].some((task) => task.id === "kept"), false);
  assert.deepEqual(result["2026-07-26"][0], {
    id: "kept",
    title: "已决定保留",
    completed: false,
  });
});

test("bulk move only moves pending overdue tasks and can be undone", () => {
  const original = fixture();
  const moved = movePendingOverdueTasks(original, TODAY);

  assert.equal(moved.movedTasks.length, 2);
  assert.deepEqual(
    moved.tasksByDate[TODAY].map((task) => task.id),
    ["today", "old", "yesterday"],
  );
  assert.deepEqual(
    moved.tasksByDate["2026-07-24"].map((task) => task.id),
    ["kept"],
  );

  const restored = undoPendingOverdueMove(moved.tasksByDate, TODAY, moved.movedTasks);
  assert.deepEqual(restored, original);
});
