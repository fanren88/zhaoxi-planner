import assert from "node:assert/strict";
import test from "node:test";

import {
  formatICloudSyncTimestamp,
  getICloudSyncPresentation,
} from "./icloudSyncStatus.js";

const baseStatus = {
  availability: "available",
  error: "",
  lastSyncedAt: "",
  location: "iCloud Drive/朝夕/朝夕自动同步.json",
  phase: "idle",
};

function presentation(status, options = {}) {
  return getICloudSyncPresentation({
    enabled: true,
    isTauri: true,
    now: new Date(2026, 6, 26, 15, 30),
    status: { ...baseStatus, ...status },
    ...options,
  });
}

test("formats recent iCloud sync times in plain language", () => {
  const now = new Date(2026, 6, 26, 15, 30);
  assert.equal(
    formatICloudSyncTimestamp(new Date(2026, 6, 26, 9, 5).toISOString(), now),
    "今天 09:05",
  );
  assert.equal(
    formatICloudSyncTimestamp(new Date(2026, 6, 25, 21, 8).toISOString(), now),
    "昨天 21:08",
  );
  assert.equal(
    formatICloudSyncTimestamp(new Date(2026, 5, 18, 7, 0).toISOString(), now),
    "6月18日 07:00",
  );
});

test("presents syncing, offline, failure, retry, and last sync states", () => {
  assert.equal(presentation({ phase: "syncing" }).label, "正在同步");

  const offline = presentation({ phase: "offline" });
  assert.equal(offline.label, "离线");
  assert.match(offline.detail, /保存在本机/);

  const failed = presentation({ error: "无法读取同步文件", phase: "error" });
  assert.equal(failed.label, "同步失败");
  assert.equal(failed.canRetry, true);
  assert.equal(failed.detail, "无法读取同步文件");

  const synced = presentation({
    lastSyncedAt: new Date(2026, 6, 26, 14, 12).toISOString(),
    phase: "success",
  });
  assert.equal(synced.label, "上次同步 今天 14:12");
  assert.equal(synced.tone, "success");
});

test("keeps unsupported and disabled states distinct from network state", () => {
  const unsupported = getICloudSyncPresentation({
    enabled: true,
    isTauri: false,
    status: { ...baseStatus, phase: "offline" },
  });
  assert.equal(unsupported.label, "仅桌面版");

  const disabled = presentation(
    { phase: "offline" },
    { enabled: false },
  );
  assert.equal(disabled.label, "未开启");
});
