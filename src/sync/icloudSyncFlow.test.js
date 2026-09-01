import assert from "node:assert/strict";
import test from "node:test";
import {
  createInitialSyncStatus,
  createSyncGate,
  getSyncCommitEffects,
  shouldAttemptICloudSync,
  statusForSyncError,
  statusFromInitialContext,
  SYNC_AFTER_SAVE_DELAY_MS,
  SYNC_INTERVAL_MS,
  SYNC_RETRY_DELAY_MS,
} from "./icloudSyncFlow.js";

test("sync attempts only when desktop, data ready, and enabled", () => {
  assert.equal(shouldAttemptICloudSync({ dataReady: true, enabled: true, isTauri: true }), true);
  assert.equal(shouldAttemptICloudSync({ dataReady: false, enabled: true, isTauri: true }), false);
  assert.equal(shouldAttemptICloudSync({ dataReady: true, enabled: false, isTauri: true }), false);
  assert.equal(shouldAttemptICloudSync({ dataReady: true, enabled: true, isTauri: false }), false);
});

test("sync gate serializes runs and reports queued retries", () => {
  const gate = createSyncGate();
  assert.equal(gate.tryBegin(), "run");
  assert.equal(gate.tryBegin(), "queue");
  assert.equal(gate.tryBegin(), "queue");
  assert.equal(gate.finish(), true);
  assert.equal(gate.finish(), false);
  assert.equal(gate.tryBegin(), "run");
});

test("statusForSyncError distinguishes offline from failures", () => {
  assert.deepEqual(statusForSyncError(new Error("任何错误"), false), { error: "", phase: "offline" });
  assert.deepEqual(
    statusForSyncError(new Error("磁盘已满"), true),
    { error: "磁盘已满", phase: "error" },
  );
  assert.deepEqual(
    statusForSyncError("字符串错误", true),
    { error: "字符串错误", phase: "error" },
  );
});

test("initial status reflects platform and network", () => {
  assert.deepEqual(
    createInitialSyncStatus({ isTauri: true, online: true }),
    {
      availability: "checking",
      error: "",
      lastSyncedAt: "",
      location: "",
      phase: "idle",
    },
  );
  assert.equal(createInitialSyncStatus({ isTauri: false, online: true }).availability, "unsupported");
  assert.equal(createInitialSyncStatus({ isTauri: true, online: false }).phase, "offline");
});

test("initial context maps availability and last sync metadata", () => {
  assert.deepEqual(
    statusFromInitialContext({ available: true, location: "iCloud/朝夕.json" }, { lastSyncedAt: "2026-09-01T08:00:00.000Z" }),
    { availability: "available", lastSyncedAt: "2026-09-01T08:00:00.000Z", location: "iCloud/朝夕.json" },
  );
  assert.deepEqual(
    statusFromInitialContext({ available: false }, null),
    { availability: "unavailable", lastSyncedAt: "", location: "" },
  );
});

test("commit effects follow reconcile kinds in order", () => {
  assert.deepEqual(
    getSyncCommitEffects({ kind: "pull", snapshot: {}, state: {} }),
    ["restore", "writeState"],
  );
  assert.deepEqual(
    getSyncCommitEffects({ kind: "merge", envelope: {}, snapshot: {}, state: {} }),
    ["restore", "writeFile", "writeState"],
  );
  assert.deepEqual(
    getSyncCommitEffects({ kind: "push", envelope: {}, state: {} }),
    ["writeFile", "writeState"],
  );
  assert.deepEqual(
    getSyncCommitEffects({ kind: "none", state: {} }),
    ["writeState"],
  );
});

test("trigger timing constants stay in the tested module", () => {
  assert.equal(SYNC_INTERVAL_MS, 30_000);
  assert.equal(SYNC_AFTER_SAVE_DELAY_MS, 1_200);
  assert.equal(SYNC_RETRY_DELAY_MS, 500);
});
