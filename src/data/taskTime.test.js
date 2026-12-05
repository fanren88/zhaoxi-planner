import test from "node:test";
import assert from "node:assert/strict";
import {
  getNearbyTaskTimeOptions,
  getSuggestedTaskTime,
  normalizeTaskTime,
  sortTasksByTime,
  TASK_TIME_OPTIONS,
} from "./taskTime.js";

test("TASK_TIME_OPTIONS covers a day in half-hour increments", () => {
  assert.equal(TASK_TIME_OPTIONS.length, 48);
  assert.deepEqual(TASK_TIME_OPTIONS.slice(0, 4), ["00:00", "00:30", "01:00", "01:30"]);
  assert.equal(TASK_TIME_OPTIONS.at(-1), "23:30");
});

test("normalizeTaskTime accepts zero-padded 24-hour times", () => {
  assert.equal(normalizeTaskTime("09:05"), "09:05");
  assert.equal(normalizeTaskTime("23:59"), "23:59");
  assert.equal(normalizeTaskTime(" 08:30 "), "08:30");
});

test("normalizeTaskTime rejects incomplete or invalid values", () => {
  assert.equal(normalizeTaskTime("9:05"), "");
  assert.equal(normalizeTaskTime("24:00"), "");
  assert.equal(normalizeTaskTime("12:60"), "");
  assert.equal(normalizeTaskTime(null), "");
});

test("getSuggestedTaskTime rounds the current time up to the next half hour", () => {
  assert.equal(getSuggestedTaskTime(new Date(2026, 6, 29, 13, 23)), "13:30");
  assert.equal(getSuggestedTaskTime(new Date(2026, 6, 29, 13, 30)), "13:30");
  assert.equal(getSuggestedTaskTime(new Date(2026, 6, 29, 13, 31)), "14:00");
  assert.equal(getSuggestedTaskTime(new Date(2026, 6, 29, 23, 59)), "23:30");
});

test("getNearbyTaskTimeOptions returns a compact window around the selected time", () => {
  assert.deepEqual(
    getNearbyTaskTimeOptions("14:15"),
    ["13:30", "14:00", "14:30", "15:00", "15:30"],
  );
  assert.deepEqual(
    getNearbyTaskTimeOptions("00:00"),
    ["00:00", "00:30", "01:00", "01:30", "02:00"],
  );
  assert.deepEqual(
    getNearbyTaskTimeOptions("23:59"),
    ["21:30", "22:00", "22:30", "23:00", "23:30"],
  );
  assert.deepEqual(
    getNearbyTaskTimeOptions("", 5, new Date(2026, 6, 29, 13, 23)),
    ["12:30", "13:00", "13:30", "14:00", "14:30"],
  );
});

test("sortTasksByTime places timed tasks first and keeps stable order", () => {
  const tasks = [
    { id: "all-day-1", title: "全天一" },
    { id: "late", title: "晚", time: "18:30" },
    { id: "early-1", title: "早一", time: "08:00" },
    { id: "early-2", title: "早二", time: "08:00" },
    { id: "all-day-2", title: "全天二" },
  ];

  assert.deepEqual(
    sortTasksByTime(tasks).map((task) => task.id),
    ["early-1", "early-2", "late", "all-day-1", "all-day-2"],
  );
});

test("sortTasksByTime ranks untimed tasks by priority then stable order", () => {
  const tasks = [
    { id: "none-1", title: "无优先级" },
    { id: "low", title: "低", priority: "low" },
    { id: "high", title: "高", priority: "high" },
    { id: "none-2", title: "无优先级二" },
    { id: "medium", title: "中", priority: "medium" },
  ];

  assert.deepEqual(
    sortTasksByTime(tasks).map((task) => task.id),
    ["high", "medium", "low", "none-1", "none-2"],
  );
});

test("sortTasksByTime breaks same-time ties by priority", () => {
  const tasks = [
    { id: "nine-low", title: "低", time: "09:00", priority: "low" },
    { id: "nine-high", title: "高", time: "09:00", priority: "high" },
    { id: "eight-none", title: "无", time: "08:00" },
  ];

  assert.deepEqual(
    sortTasksByTime(tasks).map((task) => task.id),
    ["eight-none", "nine-high", "nine-low"],
  );
});
