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
      getItem(key) {
        return storage.has(key) ? storage.get(key) : null;
      },
      removeItem(key) {
        storage.delete(key);
      },
      setItem(key, value) {
        storage.set(key, String(value));
      },
    },
    matchMedia() {
      return {
        addEventListener() {},
        matches: false,
        removeEventListener() {},
      };
    },
    removeEventListener() {},
  };
}

test("renders the App shell without runtime reference errors", async (context) => {
  const originalWindow = globalThis.window;
  globalThis.window = createBrowserStub();

  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  context.after(async () => {
    await vite.close();
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  const { App } = await vite.ssrLoadModule("/src/App.jsx");
  assert.doesNotThrow(() => renderToString(createElement(App)));
});
