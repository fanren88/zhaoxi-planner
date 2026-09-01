import assert from "node:assert/strict";
import test from "node:test";
import { NOTIFICATION_PREFERENCES_KEY } from "./useTaskNotifications.js";

test("exposes the legacy notification preferences storage key for migration tools", () => {
  assert.equal(NOTIFICATION_PREFERENCES_KEY, "zhaoxi.notification-preferences.v1");
});
