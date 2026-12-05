import assert from "node:assert/strict";
import test from "node:test";
import {
  countDueInboxTasks,
  createInboxTask,
  scheduleInboxTask,
  setInboxTaskNote,
  setInboxTaskTargetDate,
  sortInboxTasks,
} from "./inboxTasks.js";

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

test("scheduling carries the inbox task priority onto the scheduled task", () => {
  const task = createInboxTask({ id: "task-1", title: "写报告", priority: "high" });
  const result = scheduleInboxTask([task], {}, task.id, "2026-07-28");
  assert.equal(result.tasksByDate["2026-07-28"][0].priority, "high");

  const unmarked = createInboxTask({ id: "task-2", title: "随手记" });
  const plain = scheduleInboxTask([unmarked], {}, unmarked.id, "2026-07-28");
  assert.equal("priority" in plain.tasksByDate["2026-07-28"][0], false);
});

test("createInboxTask keeps valid priorities and drops invalid ones", () => {
  assert.equal(createInboxTask({ id: "a", title: "一", priority: "medium" }).priority, "medium");
  assert.equal("priority" in createInboxTask({ id: "a", title: "一", priority: "urgent" }), false);
});

test("createInboxTask trims notes and validates target dates", () => {
  const task = createInboxTask({
    id: "a",
    title: "换雪胎",
    note: "  入冬前完成  ",
    targetDate: "2026-11-15",
  });
  assert.equal(task.note, "入冬前完成");
  assert.equal(task.targetDate, "2026-11-15");

  assert.equal("note" in createInboxTask({ id: "a", title: "一", note: "   " }), false);
  assert.equal(
    "targetDate" in createInboxTask({ id: "a", title: "一", targetDate: "2026-11-5" }),
    false,
  );
});

test("setters assign and clear note and target date", () => {
  const base = [{ id: "a", title: "一" }, { id: "b", title: "二" }];

  const withNote = setInboxTaskNote(base, "a", " 为什么做 ");
  assert.equal(withNote[0].note, "为什么做");
  assert.equal("note" in withNote[1], false);

  const clearedNote = setInboxTaskNote(withNote, "a", "   ");
  assert.equal("note" in clearedNote[0], false);

  const withDate = setInboxTaskTargetDate(base, "b", "2026-12-01");
  assert.equal(withDate[1].targetDate, "2026-12-01");

  const clearedDate = setInboxTaskTargetDate(withDate, "b", "not-a-date");
  assert.equal("targetDate" in clearedDate[1], false);
});

test("sortInboxTasks orders overdue first, then today, future, and undated last", () => {
  const todayKey = "2026-11-02";
  const tasks = [
    { id: "undated-1", title: "无日期一" },
    { id: "future-b", title: "远期", targetDate: "2026-12-20" },
    { id: "today", title: "今天", targetDate: "2026-11-02" },
    { id: "future-a", title: "近期", targetDate: "2026-11-10" },
    { id: "overdue", title: "已到期", targetDate: "2026-10-30" },
    { id: "undated-2", title: "无日期二" },
  ];

  assert.deepEqual(
    sortInboxTasks(tasks, todayKey).map((task) => task.id),
    ["overdue", "today", "future-a", "future-b", "undated-1", "undated-2"],
  );
});

test("countDueInboxTasks counts items due today or earlier", () => {
  const todayKey = "2026-11-02";
  const tasks = [
    { id: "a", targetDate: "2026-11-02" },
    { id: "b", targetDate: "2026-10-30" },
    { id: "c", targetDate: "2026-11-03" },
    { id: "d" },
  ];
  assert.equal(countDueInboxTasks(tasks, todayKey), 2);
  assert.equal(countDueInboxTasks([], todayKey), 0);
});

test("scheduling drops the backlog note and target date by design", () => {
  const task = createInboxTask({
    id: "task-1",
    title: "换雪胎",
    note: "先查胎压",
    targetDate: "2026-11-15",
  });
  const result = scheduleInboxTask([task], {}, task.id, "2026-11-20");
  const scheduled = result.tasksByDate["2026-11-20"][0];
  assert.equal("note" in scheduled, false);
  assert.equal("targetDate" in scheduled, false);
});

