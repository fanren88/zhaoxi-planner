import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { useICloudSync } from "./useICloudSync.js";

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

test("useICloudSync renders without runtime reference errors", async () => {
  const originalWindow = globalThis.window;
  globalThis.window = createBrowserStub();

  function HookProbe() {
    const { enabled, status } = useICloudSync({
      dataReady: false,
      getPlannerSnapshot: () => ({}),
      isTauri: false,
      restorePlannerSnapshot: async () => true,
      saveNow: async () => true,
    });
    return createElement(
      "div",
      null,
      `enabled:${enabled} availability:${status.availability} phase:${status.phase}`,
    );
  }

  try {
    const html = renderToString(createElement(HookProbe));
    assert.equal(html, "<div>enabled:false availability:unsupported phase:idle</div>");
  } catch (error) {
    assert.fail(`render threw: ${error.message}`);
  } finally {
    globalThis.window = originalWindow;
  }
});
