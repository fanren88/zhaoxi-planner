import assert from "node:assert/strict";
import test from "node:test";
import {
  createRecurrenceRule,
  getOccurrenceDates,
  materializeRecurrences,
  recurringTaskId,
  splitRecurringSeries,
} from "./recurrence.js";

function rule(overrides = {}) {
  return createRecurrenceRule({
    id: "rule-1",
    title: "去健身房",
    startsOn: "2028-02-28",
    frequency: "daily",
    ...overrides,
  }, "2028-01-01T00:00:00.000Z");
}

test("generates daily, weekdays, and multiple weekly weekdays", () => {
  assert.deepEqual(getOccurrenceDates(rule(), "2028-03-02"), [
    "2028-02-28", "2028-02-29", "2028-03-01", "2028-03-02",
  ]);
  assert.deepEqual(getOccurrenceDates(rule({ frequency: "weekdays" }), "2028-03-05"), [
    "2028-02-28", "2028-02-29", "2028-03-01", "2028-03-02", "2028-03-03",
  ]);
  assert.deepEqual(
    getOccurrenceDates(rule({ frequency: "weekly", weekdays: [1, 3, 5] }), "2028-03-10"),
    ["2028-02-28", "2028-03-01", "2028-03-03", "2028-03-06", "2028-03-08", "2028-03-10"],
  );
});

test("uses month end and February 28 for leap-day yearly rules", () => {
  assert.deepEqual(
    getOccurrenceDates(rule({ startsOn: "2026-01-31", frequency: "monthly" }), "2026-04-30"),
    ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"],
  );
  assert.deepEqual(
    getOccurrenceDates(rule({ startsOn: "2028-02-29", frequency: "yearly" }), "2030-12-31"),
    ["2028-02-29", "2029-02-28", "2030-02-28"],
  );
});

test("respects an inclusive end date across a year boundary", () => {
  assert.deepEqual(
    getOccurrenceDates(rule({
      startsOn: "2028-12-30",
      endsOn: "2029-01-01",
      frequency: "daily",
    }), "2029-12-31"),
    ["2028-12-30", "2028-12-31", "2029-01-01"],
  );
});

test("materialization is stable, does not duplicate, and preserves edited occurrences", () => {
  const recurringRule = rule({ frequency: "weekly", weekdays: [1] });
  const existing = {
    "2028-03-01": [{
      id: recurringTaskId("rule-1", "2028-02-28"),
      title: "改期后的健身",
      completed: true,
      recurrenceId: "rule-1",
      occurrenceDate: "2028-02-28",
    }],
  };
  const first = materializeRecurrences(existing, [recurringRule], "2028-03-20");
  const second = materializeRecurrences(
    first.tasksByDate,
    first.recurrenceRules,
    "2028-03-20",
  );
  assert.equal(Object.values(second.tasksByDate).flat().length, 4);
  assert.equal(second.tasksByDate["2028-03-01"][0].title, "改期后的健身");
  assert.equal(second.tasksByDate["2028-03-01"][0].completed, true);
});

test("materialization reports whether tasks or rules changed", () => {
  const existing = {
    "2028-03-01": [{
      id: recurringTaskId("rule-1", "2028-02-28"),
      title: "去健身房",
      completed: false,
      recurrenceId: "rule-1",
      occurrenceDate: "2028-02-28",
    }],
  };
  const first = materializeRecurrences(existing, [rule({ frequency: "daily" })], "2028-03-02");
  assert.equal(first.changedTasks, true);
  assert.equal(first.changedRules, true);

  const second = materializeRecurrences(
    first.tasksByDate,
    first.recurrenceRules,
    "2028-03-02",
  );
  assert.equal(second.changedTasks, false);
  assert.equal(second.changedRules, false);
});

test("materialization flags a rule dropped by an active deletion", () => {
  const recurringRule = rule({ frequency: "daily" });
  const first = materializeRecurrences({}, [recurringRule], "2028-03-01");
  const stable = materializeRecurrences(
    first.tasksByDate,
    first.recurrenceRules,
    "2028-03-01",
  );
  assert.equal(stable.changedRules, false);

  const deleted = materializeRecurrences(
    stable.tasksByDate,
    stable.recurrenceRules,
    "2028-03-01",
    [{
      entityType: "recurrence-rule",
      entityId: "rule-1",
      deletedAt: "2028-03-02T00:00:00.000Z",
    }],
  );
  assert.equal(deleted.changedRules, true);
  assert.equal(deleted.recurrenceRules.length, 0);
});

test("normalizeRecurrenceRule keeps valid priorities and drops invalid ones", () => {
  assert.equal(rule({ priority: "low" }).priority, "low");
  assert.equal("priority" in rule({ priority: "urgent" }), false);
  assert.equal("priority" in rule(), false);
});

test("materialized occurrences inherit the rule priority", () => {
  const recurringRule = rule({ priority: "high" });
  const first = materializeRecurrences({}, [recurringRule], "2028-02-29");
  const occurrences = Object.values(first.tasksByDate).flat();
  assert.equal(occurrences.length, 2);
  assert.ok(occurrences.every((task) => task.priority === "high"));

  const plain = materializeRecurrences({}, [rule()], "2028-02-29");
  assert.ok(
    Object.values(plain.tasksByDate).flat().every((task) => !("priority" in task)),
  );
});

test("splitting a series applies a priority update to the future rule", () => {
  const recurringRule = rule({ frequency: "daily" });
  const materialized = materializeRecurrences({}, [recurringRule], "2028-03-02");
  const task = materialized.tasksByDate["2028-03-01"].find(
    (item) => item.recurrenceId === "rule-1",
  );

  const split = splitRecurringSeries({
    dateKey: "2028-03-01",
    task,
    updates: { priority: "high" },
    recurrenceRules: materialized.recurrenceRules,
    tasksByDate: materialized.tasksByDate,
    newRuleId: "rule-2",
  });

  const newRule = split.recurrenceRules.find((entry) => entry.id === "rule-2");
  assert.equal(newRule.priority, "high");
  assert.ok(
    split.tasksByDate["2028-03-01"]
      .filter((item) => item.recurrenceId === "rule-2")
      .every((item) => item.priority === "high"),
  );
  const keptOccurrence = split.tasksByDate["2028-02-28"].find(
    (item) => item.recurrenceId === "rule-1",
  );
  assert.equal("priority" in keptOccurrence, false);
});

