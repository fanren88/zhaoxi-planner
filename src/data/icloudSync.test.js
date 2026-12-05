import assert from "node:assert/strict";
import test from "node:test";
import {
  createICloudSyncEnvelope,
  mergePlannerSnapshots,
  parseICloudSyncEnvelope,
  reconcileICloudSync,
  serializeICloudSyncEnvelope,
} from "./icloudSync.js";

function snapshot(overrides = {}) {
  return {
    categories: [],
    dailyTasks: {},
    dailyNotes: {},
    periodPlans: { week: {}, month: {}, year: {} },
    goals: [],
    recurrenceRules: [],
    inboxTasks: [],
    deletedRecords: [],
    weekReviews: {},
    settings: { accent: "blue", showCompletedTasks: true, showLunarLabels: true, skin: "default", theme: "auto" },
    ...overrides,
  };
}

test("serializes and validates a versioned iCloud sync envelope", () => {
  const envelope = createICloudSyncEnvelope(snapshot(), {
    deviceId: "device-a",
    revision: 3,
    updatedAt: "2026-07-26T10:00:00.000Z",
  });
  const parsed = parseICloudSyncEnvelope(serializeICloudSyncEnvelope(envelope));

  assert.equal(parsed.revision, 3);
  assert.equal(parsed.deviceId, "device-a");
  assert.deepEqual(parsed.data, snapshot());
});

test("reads a version 1 iCloud snapshot without categories", () => {
  const oldData = snapshot();
  delete oldData.categories;
  const parsed = parseICloudSyncEnvelope(JSON.stringify({
    format: "com.zhaoxi.planner.icloud-sync",
    version: 1,
    revision: 2,
    updatedAt: "2026-07-26T10:00:00.000Z",
    deviceId: "old-device",
    data: oldData,
  }));

  assert.deepEqual(parsed.data.categories, []);
});

test("reads a version 2 iCloud snapshot with empty stage-one collections", () => {
  const oldData = snapshot();
  delete oldData.recurrenceRules;
  delete oldData.inboxTasks;
  delete oldData.deletedRecords;
  const parsed = parseICloudSyncEnvelope(JSON.stringify({
    format: "com.zhaoxi.planner.icloud-sync",
    version: 2,
    revision: 2,
    updatedAt: "2026-07-26T10:00:00.000Z",
    deviceId: "old-device",
    data: oldData,
  }));
  assert.deepEqual(parsed.data.recurrenceRules, []);
  assert.deepEqual(parsed.data.inboxTasks, []);
  assert.deepEqual(parsed.data.deletedRecords, []);
});

test("a new empty device pulls the existing iCloud snapshot", () => {
  const remoteSnapshot = snapshot({
    dailyTasks: {
      "2026-07-26": [{ id: "task-1", title: "来自旧电脑", completed: false }],
    },
  });
  const result = reconcileICloudSync({
    deviceId: "new-device",
    localChangedAt: "2026-07-26T11:00:00.000Z",
    localSnapshot: snapshot(),
    now: "2026-07-26T11:00:00.000Z",
    remoteEnvelope: createICloudSyncEnvelope(remoteSnapshot, {
      deviceId: "old-device",
      revision: 4,
      updatedAt: "2026-07-26T10:00:00.000Z",
    }),
    syncState: null,
  });

  assert.equal(result.kind, "pull");
  assert.equal(result.snapshot.dailyTasks["2026-07-26"][0].title, "来自旧电脑");
  assert.equal(result.state.remoteRevision, 4);
});

test("a device with only local changes pushes a new revision", () => {
  const base = snapshot();
  const local = snapshot({
    goals: [{
      id: "goal-1",
      title: "写一本书",
      status: "active",
      createdAt: "2026-07-26T08:00:00.000Z",
      updatedAt: "2026-07-26T08:00:00.000Z",
    }],
  });
  const result = reconcileICloudSync({
    deviceId: "device-a",
    localChangedAt: "2026-07-26T11:00:00.000Z",
    localSnapshot: local,
    now: "2026-07-26T11:00:00.000Z",
    remoteEnvelope: createICloudSyncEnvelope(base, {
      deviceId: "device-a",
      revision: 2,
      updatedAt: "2026-07-26T10:00:00.000Z",
    }),
    syncState: {
      remoteRevision: 2,
      baseSnapshot: base,
    },
  });

  assert.equal(result.kind, "push");
  assert.equal(result.envelope.revision, 3);
  assert.equal(result.envelope.data.goals.length, 1);
});

test("three-way merge preserves independent edits from both computers", () => {
  const base = snapshot({
    dailyTasks: {
      "2026-07-26": [{ id: "base", title: "原任务", completed: false }],
    },
  });
  const local = snapshot({
    dailyTasks: {
      "2026-07-26": [
        { id: "base", title: "原任务", completed: false },
        { id: "local", title: "本机新增", completed: false },
      ],
    },
  });
  const remote = snapshot({
    dailyTasks: {
      "2026-07-26": [
        { id: "base", title: "原任务", completed: false },
        { id: "remote", title: "另一台新增", completed: false },
      ],
    },
  });

  const merged = mergePlannerSnapshots(base, local, remote, true);
  assert.deepEqual(
    merged.dailyTasks["2026-07-26"].map((task) => task.id),
    ["base", "remote", "local"],
  );
});

test("three-way merge keeps a deletion when the other side did not edit the item", () => {
  const base = snapshot({
    dailyTasks: {
      "2026-07-26": [{ id: "remove-me", title: "会被删除", completed: false }],
    },
  });
  const local = snapshot({ dailyTasks: { "2026-07-26": [] } });
  const merged = mergePlannerSnapshots(base, local, base, true);

  // After normalization, empty task arrays are dropped so the key disappears.
  assert.equal("2026-07-26" in merged.dailyTasks, false);
});

test("three-way merge preserves a category assigned on another computer", () => {
  const category = {
    id: "fitness",
    name: "健身",
    createdAt: "2026-07-26T08:00:00.000Z",
  };
  const base = snapshot({ categories: [category] });
  const local = snapshot({ categories: [] });
  const remote = snapshot({
    categories: [category],
    dailyTasks: {
      "2026-07-26": [{
        id: "gym",
        title: "去健身房",
        completed: true,
        categoryId: "fitness",
      }],
    },
  });
  const merged = mergePlannerSnapshots(base, local, remote, true);

  assert.deepEqual(merged.categories, [category]);
  assert.equal(merged.dailyTasks["2026-07-26"][0].categoryId, "fitness");
});

test("the newer side wins only when both sides edit the same field", () => {
  const base = snapshot({
    dailyTasks: {
      "2026-07-26": [{ id: "task-1", title: "原始", completed: false }],
    },
  });
  const local = snapshot({
    dailyTasks: {
      "2026-07-26": [{ id: "task-1", title: "本机修改", completed: false }],
    },
  });
  const remote = snapshot({
    dailyTasks: {
      "2026-07-26": [{ id: "task-1", title: "远端修改", completed: false }],
    },
  });
  const result = reconcileICloudSync({
    deviceId: "device-a",
    localChangedAt: "2026-07-26T10:00:00.000Z",
    localSnapshot: local,
    now: "2026-07-26T12:00:00.000Z",
    remoteEnvelope: createICloudSyncEnvelope(remote, {
      deviceId: "device-b",
      revision: 2,
      updatedAt: "2026-07-26T11:00:00.000Z",
    }),
    syncState: { remoteRevision: 1, baseSnapshot: base },
  });

  assert.equal(result.kind, "merge");
  assert.equal(result.snapshot.dailyTasks["2026-07-26"][0].title, "远端修改");
  assert.equal(result.envelope.revision, 3);
});

test("an active deletion tombstone wins over an old active task", () => {
  const base = snapshot({
    dailyTasks: {
      "2026-07-28": [{ id: "task-1", title: "去健身房", completed: false }],
    },
  });
  const local = snapshot({
    deletedRecords: [{
      id: "deleted:daily-task:task-1",
      entityType: "daily-task",
      entityId: "task-1",
      title: "去健身房",
      deletedAt: "2026-07-28T10:00:00.000Z",
      visible: true,
      origin: { dateKey: "2026-07-28" },
      payload: base.dailyTasks["2026-07-28"][0],
    }],
  });
  const merged = mergePlannerSnapshots(base, local, base, true);
  assert.equal(merged.dailyTasks["2026-07-28"]?.length || 0, 0);
  assert.equal(merged.deletedRecords.length, 1);
});

test("rejects damaged iCloud sync data", () => {
  const envelope = createICloudSyncEnvelope(snapshot(), { deviceId: "device-a" });
  envelope.data.settings = null;
  assert.throws(
    () => parseICloudSyncEnvelope(JSON.stringify(envelope)),
    /不完整或已经损坏/,
  );
});

test("delete-sync-then-edit-then-restore keeps the edit and removes the tombstone", () => {
  const originalTask = {
    id: "task-1",
    title: "原始任务",
    completed: false,
  };
  const base = snapshot({
    dailyTasks: { "2026-07-28": [originalTask] },
  });
  // device-a deletes locally; tombstone ships in local snapshot
  const local = snapshot({
    dailyTasks: { "2026-07-28": [] },
    deletedRecords: [{
      id: "deleted:daily-task:task-1",
      entityType: "daily-task",
      entityId: "task-1",
      title: "原始任务",
      deletedAt: "2026-07-28T10:00:00.000Z",
      visible: true,
      origin: { dateKey: "2026-07-28" },
      payload: originalTask,
    }],
  });
  // device-b edited the same task remotely (no tombstone)
  const remote = snapshot({
    dailyTasks: {
      "2026-07-28": [{ id: "task-1", title: "已编辑标题", completed: false }],
    },
  });
  // First merge: deletion tombstone should win over remote edit because base had the task and local deleted it
  const afterDeleteMerge = mergePlannerSnapshots(base, local, remote, true);
  assert.equal(afterDeleteMerge.dailyTasks["2026-07-28"]?.length || 0, 0);
  assert.equal(afterDeleteMerge.deletedRecords.length, 1);

  // Now the user on device-a restores the task; restoration is a restoredAt timestamp on the tombstone
  const restored = snapshot({
    dailyTasks: { "2026-07-28": [{ id: "task-1", title: "已编辑标题", completed: false }] },
    deletedRecords: [{
      id: "deleted:daily-task:task-1",
      entityType: "daily-task",
      entityId: "task-1",
      title: "原始任务",
      deletedAt: "2026-07-28T10:00:00.000Z",
      restoredAt: "2026-07-28T11:00:00.000Z",
      visible: true,
      origin: { dateKey: "2026-07-28" },
      payload: originalTask,
    }],
  });
  const afterRestoreMerge = mergePlannerSnapshots(afterDeleteMerge, restored, afterDeleteMerge, true);
  // Task is present and reflects the remote edit, not the pre-deletion payload
  assert.equal(afterRestoreMerge.dailyTasks["2026-07-28"].length, 1);
  assert.equal(afterRestoreMerge.dailyTasks["2026-07-28"][0].title, "已编辑标题");
  // Tombstone is no longer active
  assert.equal(
    afterRestoreMerge.deletedRecords.find((record) => record.entityId === "task-1")?.restoredAt,
    "2026-07-28T11:00:00.000Z",
  );
});

test("future-series tombstone propagates through three-way merge and blocks remote occurrences", () => {
  const rule = {
    id: "rule-1",
    title: "晨跑",
    frequency: "weekly",
    weekdays: [1, 3, 5],
    startsOn: "2026-07-06",
    time: "07:00",
    materializedThrough: "2026-08-31",
    createdAt: "2026-07-06T08:00:00.000Z",
    updatedAt: "2026-07-06T08:00:00.000Z",
  };
  const seriesInstance = {
    id: "recurrence:rule-1:2026-07-15",
    title: "晨跑",
    completed: false,
    recurrenceId: "rule-1",
    occurrenceDate: "2026-07-15",
    time: "07:00",
  };
  const base = snapshot({
    recurrenceRules: [rule],
    dailyTasks: { "2026-07-15": [seriesInstance] },
  });
  // device-a deletes "this and future" with the recurrence-series tombstone
  const local = snapshot({
    recurrenceRules: [{ ...rule, endsOn: "2026-07-14", updatedAt: "2026-07-15T08:00:00.000Z" }],
    dailyTasks: {},
    deletedRecords: [{
      id: "deleted:recurrence-series:rule-1:2026-07-15",
      entityType: "recurrence-series",
      entityId: "rule-1:2026-07-15",
      title: "晨跑",
      deletedAt: "2026-07-15T08:00:00.000Z",
      visible: true,
      origin: { dateKey: "2026-07-15", recurrenceId: "rule-1" },
      payload: { rule, tasks: [{ dateKey: "2026-07-15", task: seriesInstance }] },
    }],
  });
  // device-b independently creates another occurrence on 2026-07-22 from the old rule
  const remoteExtraInstance = {
    id: "recurrence:rule-1:2026-07-22",
    title: "晨跑",
    completed: false,
    recurrenceId: "rule-1",
    occurrenceDate: "2026-07-22",
    time: "07:00",
  };
  const remote = snapshot({
    recurrenceRules: [rule],
    dailyTasks: { "2026-07-22": [remoteExtraInstance] },
  });
  const merged = mergePlannerSnapshots(base, local, remote, true);
  // The series tombstone should remove the remote's future instance too
  assert.equal(merged.dailyTasks["2026-07-22"]?.length || 0, 0);
  // Rule endsOn is shortened by the tombstone
  assert.equal(merged.recurrenceRules[0].endsOn, "2026-07-14");
});

test("a restored series wins over an older remote tombstone", () => {
  const rule = {
    id: "rule-1",
    title: "晨跑",
    frequency: "weekly",
    weekdays: [1],
    startsOn: "2026-07-06",
    materializedThrough: "2026-08-31",
    createdAt: "2026-07-06T08:00:00.000Z",
    updatedAt: "2026-07-06T08:00:00.000Z",
  };
  const base = snapshot({
    recurrenceRules: [rule],
    deletedRecords: [{
      id: "deleted:recurrence-series:rule-1:2026-07-13",
      entityType: "recurrence-series",
      entityId: "rule-1:2026-07-13",
      title: "晨跑",
      deletedAt: "2026-07-13T08:00:00.000Z",
      visible: true,
      origin: { dateKey: "2026-07-13", recurrenceId: "rule-1" },
      payload: { rule, tasks: [] },
    }],
  });
  const local = snapshot({
    recurrenceRules: [rule],
    deletedRecords: [{
      id: "deleted:recurrence-series:rule-1:2026-07-13",
      entityType: "recurrence-series",
      entityId: "rule-1:2026-07-13",
      title: "晨跑",
      deletedAt: "2026-07-13T08:00:00.000Z",
      restoredAt: "2026-07-13T09:00:00.000Z",
      visible: true,
      origin: { dateKey: "2026-07-13", recurrenceId: "rule-1" },
      payload: { rule, tasks: [] },
    }],
  });
  const merged = mergePlannerSnapshots(base, local, base, true);
  // The tombstone is no longer active because restoredAt > deletedAt
  assert.equal(merged.recurrenceRules.length, 1);
  assert.equal(merged.recurrenceRules[0].endsOn, undefined);
  assert.equal(
    merged.deletedRecords[0]?.restoredAt,
    "2026-07-13T09:00:00.000Z",
  );
});

test("purged 7-day tombstone still blocks the same instance", () => {
  const originalTask = {
    id: "task-1",
    title: "旧任务",
    completed: false,
  };
  const base = snapshot({
    dailyTasks: { "2026-07-01": [originalTask] },
  });
  // Local deleted 8+ days ago; payload has been purged but tombstone remains
  const local = snapshot({
    deletedRecords: [{
      id: "deleted:daily-task:task-1",
      entityType: "daily-task",
      entityId: "task-1",
      title: "旧任务",
      deletedAt: "2026-07-01T08:00:00.000Z",
      visible: false,
      purgedAt: "2026-07-09T08:00:00.000Z",
      origin: { dateKey: "2026-07-01" },
    }],
  });
  const remote = snapshot({
    dailyTasks: { "2026-07-01": [originalTask] },
  });
  const merged = mergePlannerSnapshots(base, local, remote, true);
  assert.equal(merged.dailyTasks["2026-07-01"]?.length || 0, 0);
});

test("three-way merge keeps a task priority set on one side", () => {
  const task = { id: "gym", title: "去健身房", completed: false };
  const base = snapshot({ dailyTasks: { "2026-09-03": [task] } });
  const local = snapshot({
    dailyTasks: { "2026-09-03": [{ ...task, priority: "high" }] },
  });

  const merged = mergePlannerSnapshots(base, local, base, true);
  assert.equal(merged.dailyTasks["2026-09-03"][0].priority, "high");
});
