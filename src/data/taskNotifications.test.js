import assert from "node:assert/strict";
import test from "node:test";
import { getDesiredTaskNotifications } from "./taskNotifications.js";

test("only schedules the next 64 future timed incomplete tasks", () => {
  const tasks = Array.from({ length: 70 }, (_, index) => ({
    id: `task-${index}`,
    title: `任务 ${index}`,
    completed: index === 1,
    time: `10:${String(index % 60).padStart(2, "0")}`,
  }));
  const desired = getDesiredTaskNotifications(
    { "2030-01-02": tasks, "2029-01-01": [{ id: "past", title: "过去", completed: false, time: "09:00" }] },
    new Date("2030-01-01T12:00:00"),
  );
  assert.equal(desired.length, 64);
  assert.ok(desired.every((item) => item.dateKey === "2030-01-02"));
  assert.ok(desired.every((item) => item.taskId !== "task-1"));
});

test("skips untimed, completed, and past tasks", () => {
  const desired = getDesiredTaskNotifications(
    {
      "2030-01-02": [
        { id: "no-time", title: "无时间", completed: false },
        { id: "completed", title: "已完成", completed: true, time: "10:00" },
        { id: "valid", title: "有效", completed: false, time: "10:00" },
      ],
      "2029-01-01": [
        { id: "past", title: "过去", completed: false, time: "09:00" },
      ],
    },
    new Date("2030-01-01T12:00:00"),
  );
  assert.deepEqual(desired.map((item) => item.taskId), ["valid"]);
});

test("notification IDs are stable across renders for the same task ID", () => {
  const first = getDesiredTaskNotifications(
    { "2030-01-02": [{ id: "stable", title: "稳定", completed: false, time: "10:00" }] },
    new Date("2030-01-01T12:00:00"),
  );
  const second = getDesiredTaskNotifications(
    { "2030-01-02": [{ id: "stable", title: "稳定", completed: false, time: "10:00" }] },
    new Date("2030-01-01T12:00:00"),
  );
  assert.equal(first[0].id, second[0].id);
});

test("notification IDs differ for different task IDs", () => {
  const first = getDesiredTaskNotifications(
    { "2030-01-02": [{ id: "aaa", title: "a", completed: false, time: "10:00" }] },
    new Date("2030-01-01T12:00:00"),
  );
  const second = getDesiredTaskNotifications(
    { "2030-01-02": [{ id: "zzz", title: "z", completed: false, time: "10:00" }] },
    new Date("2030-01-01T12:00:00"),
  );
  assert.notEqual(first[0].id, second[0].id);
});
