import assert from "node:assert/strict";
import test from "node:test";
import {
  createNotificationPayload,
  extractNotificationTarget,
  planNotificationReconcile,
  resolveNotificationPermission,
} from "./notificationReconcile.js";

test("resolveNotificationPermission keeps denied sticky and maps fresh denial", () => {
  assert.equal(resolveNotificationPermission("unknown", true), "granted");
  assert.equal(resolveNotificationPermission("denied", false), "denied");
  assert.equal(resolveNotificationPermission("not-granted", false), "not-granted");
  assert.equal(resolveNotificationPermission("unknown", false), "not-granted");
});

test("planNotificationReconcile cancels previous ids and gates on preferences", () => {
  const desired = [
    { id: "n-1", title: "站会", at: "2026-09-02T09:00:00.000Z", taskId: "t-1", dateKey: "2026-09-02" },
    { id: "n-2", title: "复盘", at: "2026-09-02T21:00:00.000Z", taskId: "t-2", dateKey: "2026-09-02" },
  ];
  const active = planNotificationReconcile({
    desired,
    preferences: { enabled: true, permission: "granted" },
    previousIds: ["n-0"],
  });
  assert.deepEqual(active.cancelIds, ["n-0"]);
  assert.equal(active.send, desired);
  assert.deepEqual(active.storedIds, ["n-1", "n-2"]);

  for (const preferences of [
    { enabled: false, permission: "granted" },
    { enabled: true, permission: "not-granted" },
  ]) {
    const inactive = planNotificationReconcile({ desired, preferences, previousIds: ["n-0"] });
    assert.deepEqual(inactive.cancelIds, ["n-0"]);
    assert.deepEqual(inactive.send, []);
    assert.deepEqual(inactive.storedIds, []);
  }
});

test("createNotificationPayload carries task identity for click-through", () => {
  const payload = createNotificationPayload({
    id: "n-1",
    title: "每日站会",
    at: "2026-09-02T01:00:00.000Z",
    taskId: "t-9",
    dateKey: "2026-09-02",
  });
  assert.equal(payload.id, "n-1");
  assert.equal(payload.title, "朝夕");
  assert.equal(payload.body, "每日站会");
  assert.equal(payload.scheduleAt, "2026-09-02T01:00:00.000Z");
  assert.deepEqual(payload.extra, { source: "zhaoxi-task", taskId: "t-9", dateKey: "2026-09-02" });
});

test("extractNotificationTarget requires both date and task ids", () => {
  assert.deepEqual(
    extractNotificationTarget({ extra: { dateKey: "2026-09-02", taskId: "t-9" } }),
    { dateKey: "2026-09-02", taskId: "t-9" },
  );
  assert.equal(extractNotificationTarget({ extra: { taskId: "t-9" } }), null);
  assert.equal(extractNotificationTarget({}), null);
  assert.equal(extractNotificationTarget(undefined), null);
});
