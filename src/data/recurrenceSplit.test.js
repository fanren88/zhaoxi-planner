import assert from "node:assert/strict";
import test from "node:test";
import {
  addMonthsToDateKey,
  createRecurrenceRule,
  deleteRecurringSeriesFuture,
  materializeRecurrences,
  normalizeRecurrenceRule,
  offsetDateKey,
  recurringTaskId,
  restoreRecurringSeries,
  splitRecurringSeries,
} from "./recurrence.js";
import { isDeletedRecordActive, restoreDeletedRecord } from "./deletedRecords.js";

const NOW = "2026-07-28T08:00:00.000Z";

function weeklyRule(overrides = {}) {
  return createRecurrenceRule({
    id: "rule-1",
    title: "晨跑",
    frequency: "weekly",
    weekdays: [1, 3, 5],
    startsOn: "2026-07-06",
    time: "07:00",
    categoryId: "fitness",
    ...overrides,
  }, NOW);
}

function dailyRule(overrides = {}) {
  return createRecurrenceRule({
    id: "rule-d",
    title: "阅读",
    frequency: "daily",
    startsOn: "2026-07-01",
    ...overrides,
  }, NOW);
}

function monthlyRule(overrides = {}) {
  return createRecurrenceRule({
    id: "rule-m",
    title: "月末复盘",
    frequency: "monthly",
    startsOn: "2026-01-31",
    ...overrides,
  }, NOW);
}

function yearlyRule(overrides = {}) {
  return createRecurrenceRule({
    id: "rule-y",
    title: "周年纪念",
    frequency: "yearly",
    startsOn: "2028-02-29",
    ...overrides,
  }, NOW);
}

function instance(ruleId, dateKey, overrides = {}) {
  return {
    id: recurringTaskId(ruleId, dateKey),
    title: "原任务",
    completed: false,
    recurrenceId: ruleId,
    occurrenceDate: dateKey,
    ...overrides,
  };
}

function materializedSnapshot(rule, throughDate, tasksByDate = {}) {
  return materializeRecurrences(tasksByDate, [rule], throughDate, []);
}

test("split: 仅此任务 edits only the targeted occurrence", () => {
  const rule = weeklyRule();
  const base = materializedSnapshot(rule, "2026-07-31");
  const editedDateKey = "2026-07-15";
  const editedTask = base.tasksByDate[editedDateKey][0];

  // simulate "仅此任务" title edit by mutating only that instance
  const nextTasks = {
    ...base.tasksByDate,
    [editedDateKey]: [{ ...editedTask, title: "改标题" }],
  };
  const rematerialized = materializeRecurrences(nextTasks, base.recurrenceRules, "2026-07-31", []);
  assert.equal(rematerialized.tasksByDate[editedDateKey][0].title, "改标题");
  assert.equal(rematerialized.tasksByDate["2026-07-17"][0].title, "晨跑");
});

test("split: 此任务及以后 title change creates a new rule and ends the old one", () => {
  const rule = weeklyRule();
  const base = materializedSnapshot(rule, "2026-08-31");
  const editedDateKey = "2026-07-15";
  const editedTask = base.tasksByDate[editedDateKey][0];

  const result = splitRecurringSeries({
    dateKey: editedDateKey,
    task: editedTask,
    updates: { title: "夜跑" },
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-08-31",
    now: NOW,
  });
  assert.ok(result, "split returned a result");

  const oldRule = result.recurrenceRules.find((item) => item.id === "rule-1");
  const newRule = result.recurrenceRules.find((item) => item.id === "rule-2");
  assert.equal(oldRule.endsOn, "2026-07-14");
  assert.equal(newRule.startsOn, "2026-07-15");
  assert.equal(newRule.title, "夜跑");
  assert.deepEqual(newRule.weekdays, [1, 3, 5]);
  assert.equal(newRule.categoryId, "fitness");
  assert.equal(newRule.time, "07:00");

  // old title retained before boundary, new title applied on/after
  assert.equal(result.tasksByDate["2026-07-13"][0].title, "晨跑");
  assert.equal(result.tasksByDate["2026-07-15"][0].title, "夜跑");
  assert.equal(result.tasksByDate["2026-07-17"][0].title, "夜跑");
});

test("split: editing the recurrence schedule changes frequency, weekdays and end date", () => {
  const rule = weeklyRule();
  const base = materializedSnapshot(rule, "2026-08-31");
  const editedDateKey = "2026-07-15";
  const editedTask = base.tasksByDate[editedDateKey][0];

  const result = splitRecurringSeries({
    dateKey: editedDateKey,
    task: editedTask,
    updates: {
      frequency: "weekdays",
      weekdays: [],
      endsOn: "2026-07-20",
    },
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-08-31",
    now: NOW,
  });

  const oldRule = result.recurrenceRules.find((item) => item.id === "rule-1");
  const newRule = result.recurrenceRules.find((item) => item.id === "rule-2");
  assert.equal(oldRule.endsOn, "2026-07-14");
  assert.equal(newRule.frequency, "weekdays");
  assert.deepEqual(newRule.weekdays, []);
  assert.equal(newRule.endsOn, "2026-07-20");
  assert.equal(result.tasksByDate["2026-07-13"][0].recurrenceId, "rule-1");
  assert.equal(result.tasksByDate["2026-07-15"][0].recurrenceId, "rule-2");
  assert.equal(result.tasksByDate["2026-07-20"][0].recurrenceId, "rule-2");
  assert.equal(result.tasksByDate["2026-07-21"]?.length || 0, 0);
});

test("split: clearing the recurrence end date makes the new rule open-ended", () => {
  const rule = dailyRule({ endsOn: "2026-07-20" });
  const base = materializedSnapshot(rule, "2026-07-20");
  const editedDateKey = "2026-07-15";
  const editedTask = base.tasksByDate[editedDateKey][0];

  const result = splitRecurringSeries({
    dateKey: editedDateKey,
    task: editedTask,
    updates: { endsOn: undefined },
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-07-31",
    now: NOW,
  });

  const newRule = result.recurrenceRules.find((item) => item.id === "rule-2");
  assert.equal(newRule.endsOn, undefined);
  assert.equal(result.tasksByDate["2026-07-31"][0].recurrenceId, "rule-2");
});

test("split: editing the first occurrence removes the empty old rule and does not duplicate tasks", () => {
  const rule = dailyRule();
  const base = materializedSnapshot(rule, "2026-07-31");
  const editedDateKey = "2026-07-01";
  const editedTask = base.tasksByDate[editedDateKey][0];

  const result = splitRecurringSeries({
    dateKey: editedDateKey,
    task: editedTask,
    updates: { frequency: "weekly", weekdays: [3] },
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-07-31",
    now: NOW,
  });

  assert.equal(result.recurrenceRules.some((item) => item.id === "rule-d"), false);
  assert.equal(result.tasksByDate["2026-07-01"].length, 1);
  assert.equal(result.tasksByDate["2026-07-01"][0].recurrenceId, "rule-2");

  const rematerialized = materializeRecurrences(
    result.tasksByDate,
    result.recurrenceRules,
    "2026-07-31",
    [],
  );
  assert.equal(rematerialized.tasksByDate["2026-07-01"].length, 1);
});

test("split: adding a time on 此任务及以后 only affects the new rule", () => {
  const rule = weeklyRule({ time: undefined });
  const base = materializedSnapshot(rule, "2026-08-31");
  const editedDateKey = "2026-07-15";
  const editedTask = base.tasksByDate[editedDateKey][0];

  const result = splitRecurringSeries({
    dateKey: editedDateKey,
    task: editedTask,
    updates: { time: "18:30" },
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-08-31",
    now: NOW,
  });

  const oldRule = result.recurrenceRules.find((item) => item.id === "rule-1");
  const newRule = result.recurrenceRules.find((item) => item.id === "rule-2");
  assert.equal(oldRule.time, undefined);
  assert.equal(newRule.time, "18:30");
  assert.equal(result.tasksByDate["2026-07-15"][0].time, "18:30");
  assert.equal(result.tasksByDate["2026-07-13"][0].time, undefined);
});

test("split: clearing a time on 此任务及以后 removes time on the new rule", () => {
  const rule = weeklyRule();
  const base = materializedSnapshot(rule, "2026-08-31");
  const editedDateKey = "2026-07-15";
  const editedTask = base.tasksByDate[editedDateKey][0];

  const result = splitRecurringSeries({
    dateKey: editedDateKey,
    task: editedTask,
    updates: { time: undefined },
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-08-31",
    now: NOW,
  });

  const newRule = result.recurrenceRules.find((item) => item.id === "rule-2");
  assert.equal(newRule.time, undefined);
  assert.equal(result.tasksByDate["2026-07-15"][0].time, undefined);
});

test("split: adding a category on 此任务及以后 attaches categoryId to the new rule only", () => {
  const rule = weeklyRule({ categoryId: undefined });
  const base = materializedSnapshot(rule, "2026-08-31");
  const editedDateKey = "2026-07-15";
  const editedTask = base.tasksByDate[editedDateKey][0];

  const result = splitRecurringSeries({
    dateKey: editedDateKey,
    task: editedTask,
    updates: { categoryId: "study" },
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-08-31",
    now: NOW,
  });

  const oldRule = result.recurrenceRules.find((item) => item.id === "rule-1");
  const newRule = result.recurrenceRules.find((item) => item.id === "rule-2");
  assert.equal(oldRule.categoryId, undefined);
  assert.equal(newRule.categoryId, "study");
  assert.equal(result.tasksByDate["2026-07-15"][0].categoryId, "study");
});

test("split: clearing the category on 此任务及以后 removes categoryId from the new rule", () => {
  const rule = weeklyRule();
  const base = materializedSnapshot(rule, "2026-08-31");
  const editedDateKey = "2026-07-15";
  const editedTask = base.tasksByDate[editedDateKey][0];

  const result = splitRecurringSeries({
    dateKey: editedDateKey,
    task: editedTask,
    updates: { categoryId: undefined },
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-08-31",
    now: NOW,
  });

  const newRule = result.recurrenceRules.find((item) => item.id === "rule-2");
  assert.equal(newRule.categoryId, undefined);
  assert.equal(result.tasksByDate["2026-07-15"][0].categoryId, undefined);
});

test("split: 此任务及以后 reschedule shifts weekly weekdays by the date diff", () => {
  const rule = weeklyRule();
  // 2026-07-13 is Monday (weekday 1) — within [1,3,5]
  const base = materializedSnapshot(rule, "2026-08-31");
  const sourceDateKey = "2026-07-13";
  const sourceTask = base.tasksByDate[sourceDateKey][0];
  const targetDateKey = "2026-07-14"; // Tuesday

  const result = splitRecurringSeries({
    dateKey: sourceDateKey,
    task: sourceTask,
    updates: {},
    targetDateKey,
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-08-31",
    now: NOW,
  });

  const newRule = result.recurrenceRules.find((item) => item.id === "rule-2");
  // shift +1: Mon→Tue (2), Wed→Thu (4), Fri→Sat (6)
  assert.deepEqual(newRule.weekdays, [2, 4, 6]);
  assert.equal(newRule.startsOn, targetDateKey);
  // No occurrence on the old Monday slot from the new rule
  const newRuleDates = Object.entries(result.tasksByDate)
    .flatMap(([dateKey, tasks]) => tasks.map((task) => ({ dateKey, recurrenceId: task.recurrenceId })))
    .filter((entry) => entry.recurrenceId === "rule-2")
    .map((entry) => entry.dateKey)
    .sort();
  // Verify Tuesday/Thursday/Saturday pattern — anchor + first three follow-ups
  assert.deepEqual(newRuleDates.slice(0, 4), ["2026-07-14", "2026-07-16", "2026-07-18", "2026-07-21"]);
  // No Mondays/Wednesdays/Fridays from the new rule
  assert.ok(
    newRuleDates.every((date) => {
      const weekday = new Date(`${date}T12:00:00Z`).getDay();
      return [2, 4, 6].includes(weekday);
    }),
    "all dates land on Tue/Thu/Sat",
  );
});

test("split: 此任务及以后 backward reschedule wraps weekdays correctly", () => {
  const rule = weeklyRule();
  const base = materializedTruncated(rule, "2026-07-31");
  const sourceDateKey = "2026-07-15"; // Wednesday
  const sourceTask = base.tasksByDate[sourceDateKey][0];
  const targetDateKey = "2026-07-13"; // Monday → shift -2 ≡ +5

  const result = splitRecurringSeries({
    dateKey: sourceDateKey,
    task: sourceTask,
    updates: {},
    targetDateKey,
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-07-31",
    now: NOW,
  });

  const newRule = result.recurrenceRules.find((item) => item.id === "rule-2");
  // shift -2: Mon→Sat (6), Wed→Mon (1), Fri→Wed (3) → sorted [1, 3, 6]
  assert.deepEqual(newRule.weekdays, [1, 3, 6]);
});

function materializedTruncated(rule, throughDate) {
  return materializeRecurrences({}, [rule], throughDate, []);
}

test("split: monthly-31 此任务及以后 anchored on new startsOn", () => {
  const rule = monthlyRule();
  const base = materializedTruncated(rule, "2026-12-31");
  const sourceDateKey = "2026-08-31";
  const sourceTask = base.tasksByDate[sourceDateKey][0];
  const targetDateKey = "2026-08-15";

  const result = splitRecurringSeries({
    dateKey: sourceDateKey,
    task: sourceTask,
    updates: {},
    targetDateKey,
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-m2",
    throughDate: "2026-12-31",
    now: NOW,
  });

  const newRule = result.recurrenceRules.find((item) => item.id === "rule-m2");
  assert.equal(newRule.startsOn, "2026-08-15");
  const newDates = Object.entries(result.tasksByDate)
    .flatMap(([dateKey, tasks]) => tasks.map((task) => ({ dateKey, id: task.recurrenceId })))
    .filter((entry) => entry.id === "rule-m2")
    .map((entry) => entry.dateKey)
    .sort();
  // Anchor is 15th: 8/15, 9/15, 10/15, 11/15, 12/15
  assert.deepEqual(newDates, ["2026-08-15", "2026-09-15", "2026-10-15", "2026-11-15", "2026-12-15"]);
});

test("split: yearly Feb-29 此任务及以后 anchors on new startsOn and falls back to month end", () => {
  const rule = yearlyRule();
  // original rule materializes 2028-02-29, 2029-02-28, 2030-02-28, 2031-02-28
  const base = materializeRecurrences({}, [rule], "2032-12-31", []);
  const sourceDateKey = "2029-02-28";
  const sourceTask = base.tasksByDate[sourceDateKey][0];
  const targetDateKey = "2029-03-01";

  const result = splitRecurringSeries({
    dateKey: sourceDateKey,
    task: sourceTask,
    updates: {},
    targetDateKey,
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-y2",
    throughDate: "2032-12-31",
    now: NOW,
  });

  const newRule = result.recurrenceRules.find((item) => item.id === "rule-y2");
  assert.equal(newRule.startsOn, "2029-03-01");
  assert.equal(newRule.frequency, "yearly");
  // New rule generates 3/1 each year — not Feb 28/29
  const newDates = Object.entries(result.tasksByDate)
    .flatMap(([dateKey, tasks]) => tasks.map((task) => ({ dateKey, id: task.recurrenceId })))
    .filter((entry) => entry.id === "rule-y2")
    .map((entry) => entry.dateKey)
    .sort();
  assert.deepEqual(newDates, ["2029-03-01", "2030-03-01", "2031-03-01", "2032-03-01"]);
});

test("split: occurrenceDate never changes on reschedule (instance-level move)", () => {
  const rule = dailyRule();
  const base = materializedTruncated(rule, "2026-07-31");
  const sourceDateKey = "2026-07-15";
  const sourceTask = base.tasksByDate[sourceDateKey][0];

  // simulate "仅此任务" date move: remove from source date and reinsert at target
  // but keep occurrenceDate so statistics continue to compute from the original day
  const targetDateKey = "2026-07-20";
  const nextTasks = { ...base.tasksByDate };
  nextTasks[sourceDateKey] = nextTasks[sourceDateKey].filter((task) => task.id !== sourceTask.id);
  nextTasks[targetDateKey] = [...(nextTasks[targetDateKey] || []), sourceTask];
  // re-materialize should not duplicate because representedOccurrences is keyed on recurrenceId+occurrenceDate
  const rematerialized = materializeRecurrences(nextTasks, base.recurrenceRules, "2026-07-31", []);
  const total = Object.values(rematerialized.tasksByDate).flat().length;
  // from 7/1 to 7/31, 31 daily occurrences — should still be 31 after the move
  assert.equal(total, 31);
  // moved task keeps its original occurrenceDate
  const moved = rematerialized.tasksByDate[targetDateKey].find((task) => task.id === sourceTask.id);
  assert.equal(moved.occurrenceDate, sourceDateKey);
});

test("split: reschedule instance across month boundary keeps occurrenceDate stable", () => {
  const rule = dailyRule();
  const base = materializedTruncated(rule, "2026-08-15");
  const sourceDateKey = "2026-07-31";
  const sourceTask = base.tasksByDate[sourceDateKey][0];
  const targetDateKey = "2026-08-05";

  const nextTasks = { ...base.tasksByDate };
  nextTasks[sourceDateKey] = nextTasks[sourceDateKey].filter((task) => task.id !== sourceTask.id);
  nextTasks[targetDateKey] = [...(nextTasks[targetDateKey] || []), sourceTask];
  const rematerialized = materializeRecurrences(nextTasks, base.recurrenceRules, "2026-08-15", []);
  const moved = rematerialized.tasksByDate[targetDateKey].find((task) => task.id === sourceTask.id);
  assert.equal(moved.occurrenceDate, sourceDateKey);
});

test("delete future series: ends old rule above boundary and emits one trash record", () => {
  const rule = weeklyRule();
  const base = materializedTruncated(rule, "2026-08-31");
  const sourceDateKey = "2026-07-15";
  const sourceTask = base.tasksByDate[sourceDateKey][0];

  const result = deleteRecurringSeriesFuture({
    dateKey: sourceDateKey,
    task: sourceTask,
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    now: NOW,
  });
  assert.ok(result);
  const updatedRule = result.recurrenceRules.find((item) => item.id === "rule-1");
  assert.equal(updatedRule.endsOn, "2026-07-14");
  assert.equal(result.deletedRecordEntityId, "rule-1:2026-07-15");
  assert.equal(result.deletedRecordOrigin.recurrenceId, "rule-1");
  assert.equal(result.deletedRecordOrigin.dateKey, "2026-07-15");
  // No future occurrences remain
  const futureOccurrences = Object.entries(result.tasksByDate)
    .flatMap(([dateKey, tasks]) => tasks.map((task) => ({ dateKey, recurrenceId: task.recurrenceId })))
    .filter((entry) => entry.recurrenceId === "rule-1" && entry.dateKey >= "2026-07-15");
  assert.equal(futureOccurrences.length, 0);
});

test("restore future series: rebuilds rule, dedupes with already-materialized instances", () => {
  const rule = weeklyRule();
  const base = materializedTruncated(rule, "2026-08-31");
  const sourceDateKey = "2026-07-15";
  const sourceTask = base.tasksByDate[sourceDateKey][0];

  const deleted = deleteRecurringSeriesFuture({
    dateKey: sourceDateKey,
    task: sourceTask,
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    now: NOW,
  });
  const record = {
    id: `deleted:recurrence-series:${deleted.deletedRecordEntityId}`,
    entityType: "recurrence-series",
    entityId: deleted.deletedRecordEntityId,
    title: "晨跑",
    deletedAt: NOW,
    visible: true,
    origin: deleted.deletedRecordOrigin,
    payload: deleted.deletedRecordPayload,
  };

  // Meanwhile another device already materialized one instance for 2026-07-22
  // (simulate it landing in tasksByDate before restore)
  const remotePreExisting = {
    ...deleted.tasksByDate,
    "2026-07-22": [instance("rule-1", "2026-07-22")],
  };

  const restored = restoreRecurringSeries({
    record,
    recurrenceRules: deleted.recurrenceRules,
    tasksByDate: remotePreExisting,
    deletedRecords: [],
    categoryIds: ["fitness"],
    throughDate: "2026-08-31",
  });
  assert.ok(restored);
  const restoredRule = restored.recurrenceRules.find((item) => item.id === "rule-1");
  assert.equal(restoredRule.endsOn, undefined);
  const ruleDates = Object.entries(restored.tasksByDate)
    .flatMap(([dateKey, tasks]) => tasks.map((task) => ({ dateKey, recurrenceId: task.recurrenceId })))
    .filter((entry) => entry.recurrenceId === "rule-1")
    .map((entry) => entry.dateKey)
    .sort();
  // Pre-existing 7/22 should NOT be duplicated
  const july22 = restored.tasksByDate["2026-07-22"];
  assert.equal(july22.filter((task) => task.recurrenceId === "rule-1").length, 1);
  // Future occurrences are re-materialized
  assert.ok(ruleDates.includes("2026-07-15"));
  assert.ok(ruleDates.includes("2026-08-21"));
});

test("restore future series: clears dangling categoryId after restore", () => {
  const rule = weeklyRule();
  const base = materializedTruncated(rule, "2026-08-31");
  const sourceDateKey = "2026-07-15";
  const sourceTask = base.tasksByDate[sourceDateKey][0];

  const deleted = deleteRecurringSeriesFuture({
    dateKey: sourceDateKey,
    task: sourceTask,
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    now: NOW,
  });
  const record = {
    id: `deleted:recurrence-series:${deleted.deletedRecordEntityId}`,
    entityType: "recurrence-series",
    entityId: deleted.deletedRecordEntityId,
    title: "晨跑",
    deletedAt: NOW,
    visible: true,
    origin: deleted.deletedRecordOrigin,
    payload: deleted.deletedRecordPayload,
  };

  const restored = restoreRecurringSeries({
    record,
    recurrenceRules: deleted.recurrenceRules,
    tasksByDate: deleted.tasksByDate,
    deletedRecords: [],
    categoryIds: [], // fitness category no longer exists
    throughDate: "2026-08-31",
  });
  const restoredRule = restored.recurrenceRules.find((item) => item.id === "rule-1");
  assert.equal(restoredRule.categoryId, undefined);
  const sampleTask = restored.tasksByDate["2026-07-15"][0];
  assert.equal(sampleTask.categoryId, undefined);
});

test("split: same-date 此任务及以后 does not shift weekdays", () => {
  const rule = weeklyRule();
  const base = materializedTruncated(rule, "2026-08-31");
  const sourceDateKey = "2026-07-15";
  const sourceTask = base.tasksByDate[sourceDateKey][0];

  const result = splitRecurringSeries({
    dateKey: sourceDateKey,
    task: sourceTask,
    updates: { title: "改成夜跑" },
    recurrenceRules: base.recurrenceRules,
    tasksByDate: base.tasksByDate,
    newRuleId: "rule-2",
    throughDate: "2026-08-31",
    now: NOW,
  });
  const newRule = result.recurrenceRules.find((item) => item.id === "rule-2");
  assert.deepEqual(newRule.weekdays, [1, 3, 5]);
});

test("split: preserves previously completed/edited occurrences below the boundary", () => {
  const rule = weeklyRule();
  const base = materializedTruncated(rule, "2026-08-31");
  const completedDateKey = "2026-07-13";
  const completedTask = base.tasksByDate[completedDateKey][0];
  // mutate one historical occurrence to mark it completed + renamed
  const mutated = {
    ...base.tasksByDate,
    [completedDateKey]: [{ ...completedTask, title: "重要", completed: true }],
  };
  const editedDateKey = "2026-07-22";
  const editedTask = mutated[editedDateKey][0];

  const result = splitRecurringSeries({
    dateKey: editedDateKey,
    task: editedTask,
    updates: { title: "改后续" },
    recurrenceRules: base.recurrenceRules,
    tasksByDate: mutated,
    newRuleId: "rule-2",
    throughDate: "2026-08-31",
    now: NOW,
  });
  const preserved = result.tasksByDate[completedDateKey][0];
  assert.equal(preserved.title, "重要");
  assert.equal(preserved.completed, true);
});

test("split: null result when the task has no recurrenceId", () => {
  const result = splitRecurringSeries({
    dateKey: "2026-07-15",
    task: { id: "oneoff", title: "一次性任务", completed: false },
    updates: { title: "x" },
    recurrenceRules: [],
    tasksByDate: {},
    newRuleId: "rule-2",
    throughDate: "2026-08-31",
    now: NOW,
  });
  assert.equal(result, null);
});

test("offsetDateKey and addMonthsToDateKey handle month-end correctly", () => {
  assert.equal(offsetDateKey("2026-02-28", 1), "2026-03-01");
  assert.equal(offsetDateKey("2028-02-29", 1), "2028-03-01");
  assert.equal(addMonthsToDateKey("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonthsToDateKey("2026-03-31", 1), "2026-04-30");
  assert.equal(addMonthsToDateKey("2026-12-31", 1), "2027-01-31");
});

test("restoreDeletedRecord timestamp is honored in active-deletion check", () => {
  const record = {
    id: "deleted:daily-task:task-1",
    entityType: "daily-task",
    entityId: "task-1",
    title: "",
    deletedAt: "2026-07-28T08:00:00.000Z",
    visible: true,
    origin: {},
  };
  const restored = restoreDeletedRecord([record], record.id, "2026-07-28T09:00:00.000Z");
  assert.equal(isDeletedRecordActive(restored[0]), false);
});
