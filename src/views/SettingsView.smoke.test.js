import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";

function createBrowserStub() {
  const storage = new Map();
  return {
    addEventListener() {},
    dispatchEvent() {},
    innerHeight: 900,
    innerWidth: 1440,
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      removeEventListener() {},
      removeItem: (key) => storage.delete(key),
      setItem: (key, value) => storage.set(key, String(value)),
    },
    matchMedia() {
      return { addEventListener() {}, matches: false, removeEventListener() {} };
    },
    removeEventListener() {},
  };
}

function createSettingsProps(section) {
  return {
    backupAction: { status: "idle", message: "" },
    categories: [{ id: "c-1", name: "工作", createdAt: "2026-09-01T00:00:00.000Z" }],
    deletedRecords: [],
    inboxTasks: [],
    iCloudSync: {
      enabled: false,
      setEnabled() {},
      status: { availability: "unsupported", error: "", lastSyncedAt: "", location: "", phase: "idle" },
      syncNow: async () => {},
    },
    isTauri: false,
    notificationPreferences: { enabled: true, permission: "unknown", rationaleShown: false },
    onClearTrash() {},
    onCreateCategory() {},
    onDeleteCategory() {},
    onExportBackup() {},
    onImportBackup() {},
    onNotificationToggle() {},
    onPermanentDelete() {},
    onRenameCategory() {},
    onRestoreDeleted() {},
    recurrenceRules: [],
    section,
    setSection() {},
    setSettings() {},
    settings: { showCompletedTasks: true, theme: "auto" },
    tasksByDate: {},
  };
}

test("renders every settings section without runtime reference errors", async (context) => {
  const originalWindow = globalThis.window;
  globalThis.window = createBrowserStub();

  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { SettingsView } = await vite.ssrLoadModule("/src/views/SettingsView.jsx");
    for (const section of ["general", "appearance", "shortcuts", "data"]) {
      const html = renderToString(createElement(SettingsView, createSettingsProps(section)));
      assert.ok(html.includes("设置"), `${section} 区块应渲染设置页骨架`);
    }
    // 快捷键目录的每一条都必须渲染出按键标识
    const shortcutsHtml = renderToString(createElement(SettingsView, createSettingsProps("shortcuts")));
    assert.ok(shortcutsHtml.includes("切换日历视图"));
    assert.ok(shortcutsHtml.includes("回到今天"));
  } finally {
    await vite.close();
    globalThis.window = originalWindow;
  }
  context.after(() => {});
});
