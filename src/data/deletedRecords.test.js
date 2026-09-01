import assert from "node:assert/strict";
import test from "node:test";
import {
  activeTrashRecords,
  applyActiveDeletions,
  createDeletedRecord,
  purgeExpiredDeletedRecords,
  restoreDeletedRecord,
} from "./deletedRecords.js";

test("active deletion removes an entity and a later restore reactivates it", () => {
  const record = createDeletedRecord({
    entityType: "daily-task",
    entityId: "task-1",
    title: "去健身房",
    payload: { id: "task-1", title: "去健身房", completed: false },
  }, "2026-07-28T10:00:00.000Z");
  const snapshot = {
    dailyTasks: {
      "2026-07-28": [{ id: "task-1", title: "去健身房", completed: false }],
    },
    periodPlans: { week: {}, month: {}, year: {} },
    goals: [],
    recurrenceRules: [],
    inboxTasks: [],
    deletedRecords: [record],
  };
  assert.equal(applyActiveDeletions(snapshot).dailyTasks["2026-07-28"].length, 0);
  const restored = restoreDeletedRecord(
    [record],
    record.id,
    "2026-07-28T10:01:00.000Z",
  );
  assert.equal(applyActiveDeletions({ ...snapshot, deletedRecords: restored }).dailyTasks["2026-07-28"].length, 1);
});

test("seven-day cleanup drops payload but retains a hidden tombstone", () => {
  const record = createDeletedRecord({
    entityType: "long-term-goal",
    entityId: "goal-1",
    title: "种一棵树",
    payload: { id: "goal-1", title: "种一棵树" },
  }, "2026-07-01T00:00:00.000Z");
  const [purged] = purgeExpiredDeletedRecords([record], "2026-07-09T00:00:00.000Z");
  assert.equal(purged.payload, undefined);
  assert.equal(purged.visible, false);
  assert.equal(activeTrashRecords([purged]).length, 0);
});

test("a future-series tombstone removes remote occurrences even after payload cleanup", () => {
  const record = createDeletedRecord({
    entityType: "recurrence-series",
    entityId: "rule-1:2026-08-03",
    title: "去健身房",
    origin: { recurrenceId: "rule-1", dateKey: "2026-08-03" },
    payload: { rule: { id: "rule-1" } },
  }, "2026-07-28T10:00:00.000Z");
  const [tombstone] = purgeExpiredDeletedRecords(
    [record],
    "2026-08-05T10:00:00.000Z",
  );
  const snapshot = applyActiveDeletions({
    dailyTasks: {
      "2026-08-03": [{
        id: "instance-1",
        title: "去健身房",
        completed: false,
        recurrenceId: "rule-1",
        occurrenceDate: "2026-08-03",
      }],
    },
    periodPlans: { week: {}, month: {}, year: {} },
    goals: [],
    recurrenceRules: [{
      id: "rule-1",
      title: "去健身房",
      startsOn: "2026-07-01",
      materializedThrough: "2027-07-01",
    }],
    inboxTasks: [],
    deletedRecords: [tombstone],
  });
  assert.equal(snapshot.dailyTasks["2026-08-03"].length, 0);
  assert.equal(snapshot.recurrenceRules[0].endsOn, "2026-08-02");
});
