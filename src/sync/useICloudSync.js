import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  parseICloudSyncEnvelope,
  parseICloudSyncState,
  reconcileICloudSync,
  serializeICloudSyncEnvelope,
} from "../data/icloudSync.js";
import { isBrowserOnline } from "./icloudSyncStatus.js";

const ICLOUD_SYNC_ENABLED_KEY = "zhaoxi.icloud-sync.enabled.v1";
const SYNC_INTERVAL_MS = 30_000;
const SYNC_AFTER_SAVE_DELAY_MS = 1_200;

function readEnabledPreference() {
  try {
    return window.localStorage.getItem(ICLOUD_SYNC_ENABLED_KEY) === "true";
  } catch {
    return false;
  }
}

function createDeviceId() {
  return globalThis.crypto?.randomUUID?.() || `device-${Date.now()}`;
}

export function useICloudSync({
  dataReady,
  getPlannerSnapshot,
  isTauri,
  restorePlannerSnapshot,
  saveNow,
}) {
  const [enabled, setEnabled] = useState(readEnabledPreference);
  const [status, setStatus] = useState({
    availability: isTauri ? "checking" : "unsupported",
    error: "",
    lastSyncedAt: "",
    location: "",
    phase: isBrowserOnline() ? "idle" : "offline",
  });
  const mountedRef = useRef(true);
  const syncingRef = useRef(false);
  const queuedRef = useRef(false);
  const retryTimerRef = useRef(null);
  const afterSaveTimerRef = useRef(null);
  const localChangedAtRef = useRef(new Date().toISOString());
  const deviceIdRef = useRef("");

  const updateStatus = useCallback((updates) => {
    if (!mountedRef.current) return;
    setStatus((current) => ({ ...current, ...updates }));
  }, []);

  const syncNow = useCallback(async () => {
    if (!isTauri || !dataReady || !enabled) return;
    if (!isBrowserOnline()) {
      updateStatus({ error: "", phase: "offline" });
      return;
    }
    if (syncingRef.current) {
      queuedRef.current = true;
      return;
    }

    syncingRef.current = true;
    queuedRef.current = false;
    updateStatus({ error: "", phase: "syncing" });

    try {
      const saved = await saveNow();
      if (!saved) throw new Error("本机数据尚未保存，暂时无法同步");

      const context = await invoke("load_icloud_sync_context");
      if (!context.available) {
        updateStatus({
          availability: "unavailable",
          error: "请先在系统设置中登录 Apple 账户并开启 iCloud Drive",
          location: "",
          phase: "error",
        });
        return;
      }

      const syncState = parseICloudSyncState(context.stateContents);
      const deviceId = syncState?.deviceId || deviceIdRef.current || createDeviceId();
      deviceIdRef.current = deviceId;
      const remoteEnvelope = context.remoteContents
        ? parseICloudSyncEnvelope(context.remoteContents)
        : null;
      const now = new Date().toISOString();
      const result = reconcileICloudSync({
        deviceId,
        localChangedAt: localChangedAtRef.current,
        localSnapshot: getPlannerSnapshot(),
        now,
        remoteEnvelope,
        syncState,
      });

      if (result.kind === "pull" || result.kind === "merge") {
        const restored = await restorePlannerSnapshot(result.snapshot);
        if (!restored) throw new Error("iCloud 数据无法保存到本机");
      }
      if (result.envelope) {
        await invoke("write_icloud_sync_file", {
          contents: serializeICloudSyncEnvelope(result.envelope),
        });
      }
      await invoke("write_icloud_sync_state", {
        contents: `${JSON.stringify(result.state, null, 2)}\n`,
      });

      localChangedAtRef.current = now;
      updateStatus({
        availability: "available",
        error: "",
        lastSyncedAt: now,
        location: context.location || "iCloud Drive/朝夕/朝夕自动同步.json",
        phase: "success",
      });
    } catch (error) {
      if (!isBrowserOnline()) {
        updateStatus({ error: "", phase: "offline" });
      } else {
        updateStatus({
          error: error instanceof Error ? error.message : String(error),
          phase: "error",
        });
      }
    } finally {
      syncingRef.current = false;
      if (queuedRef.current && mountedRef.current) {
        queuedRef.current = false;
        retryTimerRef.current = window.setTimeout(syncNow, 500);
      }
    }
  }, [
    dataReady,
    enabled,
    getPlannerSnapshot,
    isTauri,
    restorePlannerSnapshot,
    saveNow,
    updateStatus,
  ]);

  const setSyncEnabled = useCallback((nextEnabled) => {
    try {
      window.localStorage.setItem(ICLOUD_SYNC_ENABLED_KEY, String(nextEnabled));
    } catch {
      // The in-memory preference still works for the current session.
    }
    setEnabled(nextEnabled);
    updateStatus({
      error: "",
      phase: nextEnabled && !isBrowserOnline() ? "offline" : "idle",
    });
  }, [updateStatus]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      if (afterSaveTimerRef.current) window.clearTimeout(afterSaveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isTauri || !dataReady) return undefined;
    let cancelled = false;

    invoke("load_icloud_sync_context")
      .then((context) => {
        if (cancelled) return;
        const syncState = parseICloudSyncState(context.stateContents);
        if (syncState?.deviceId) deviceIdRef.current = syncState.deviceId;
        updateStatus({
          availability: context.available ? "available" : "unavailable",
          lastSyncedAt: syncState?.lastSyncedAt || "",
          location: context.location || "",
        });
      })
      .catch((error) => {
        if (cancelled) return;
        updateStatus({
          availability: "unavailable",
          error: error instanceof Error ? error.message : String(error),
          phase: "error",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [dataReady, isTauri, updateStatus]);

  useEffect(() => {
    if (!enabled || !dataReady || !isTauri) return undefined;

    syncNow();
    const interval = window.setInterval(syncNow, SYNC_INTERVAL_MS);
    const handleFocus = () => syncNow();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") syncNow();
    };
    const handleOffline = () => updateStatus({ error: "", phase: "offline" });
    const handleOnline = () => {
      updateStatus({ error: "", phase: "idle" });
      syncNow();
    };
    window.addEventListener("focus", handleFocus);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [dataReady, enabled, isTauri, syncNow, updateStatus]);

  useEffect(() => {
    const handlePlannerSaved = () => {
      localChangedAtRef.current = new Date().toISOString();
      if (!enabled || !dataReady || !isTauri) return;
      if (afterSaveTimerRef.current) window.clearTimeout(afterSaveTimerRef.current);
      afterSaveTimerRef.current = window.setTimeout(syncNow, SYNC_AFTER_SAVE_DELAY_MS);
    };
    window.addEventListener("zhaoxi:planner-saved", handlePlannerSaved);
    return () => window.removeEventListener("zhaoxi:planner-saved", handlePlannerSaved);
  }, [dataReady, enabled, isTauri, syncNow]);

  return {
    enabled,
    setEnabled: setSyncEnabled,
    status,
    syncNow,
  };
}
