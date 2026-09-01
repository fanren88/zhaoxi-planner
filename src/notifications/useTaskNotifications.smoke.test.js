import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { useTaskNotifications } from "./useTaskNotifications.js";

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

test("useTaskNotifications renders without runtime reference errors", async (context) => {
  const originalWindow = globalThis.window;
  globalThis.window = createBrowserStub();

  function HookProbe() {
    const { preferences } = useTaskNotifications({
      dataReady: false,
      isTauri: false,
      tasksByDate: {},
      onNotificationClick: undefined,
    });
    return createElement("div", null, `enabled:${preferences.enabled}`);
  }

  try {
    const html = renderToString(createElement(HookProbe));
    assert.equal(html, "<div>enabled:true</div>");
  } catch (error) {
    assert.fail(`render threw: ${error.message}`);
  } finally {
    globalThis.window = originalWindow;
  }
  context.after(() => {});
});
