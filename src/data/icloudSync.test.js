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
    weekReviews: {},
    settings: { showCompletedTasks: true, theme: "auto" },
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

  assert.deepEqual(merged.dailyTasks["2026-07-26"], []);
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

test("rejects damaged iCloud sync data", () => {
  const envelope = createICloudSyncEnvelope(snapshot(), { deviceId: "device-a" });
  envelope.data.settings = null;
  assert.throws(
    () => parseICloudSyncEnvelope(JSON.stringify(envelope)),
    /不完整或已经损坏/,
  );
});
