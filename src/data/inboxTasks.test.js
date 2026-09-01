import assert from "node:assert/strict";
import test from "node:test";
import { createInboxTask, scheduleInboxTask } from "./inboxTasks.js";

test("scheduling keeps the stable id and moves an inbox task onto a date", () => {
  const task = createInboxTask({ id: "task-1", title: "  去健身房  ", categoryId: "fitness" });
  const result = scheduleInboxTask([task], {}, task.id, "2026-07-28");
  assert.equal(result.inboxTasks.length, 0);
  assert.deepEqual(result.tasksByDate["2026-07-28"][0], {
    id: "task-1",
    title: "去健身房",
    completed: false,
    createdAt: task.createdAt,
    updatedAt: result.tasksByDate["2026-07-28"][0].updatedAt,
    categoryId: "fitness",
  });
});

