import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getDesiredTaskNotifications } from "../data/taskNotifications.js";
import {
  createNotificationPayload,
  extractNotificationTarget,
  planNotificationReconcile,
  resolveNotificationPermission,
} from "./notificationReconcile.js";

const NOTIFICATION_PREFS_KEY = "zhaoxi.notification-preferences.v1";
const NOTIFICATION_IDS_KEY = "zhaoxi.notification-ids.v1";

function readDeviceJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeDeviceJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore — device-local prefs are best-effort
  }
}

export const NOTIFICATION_PREFERENCES_KEY = NOTIFICATION_PREFS_KEY;

export function useTaskNotifications({ dataReady, isTauri, tasksByDate, onNotificationClick }) {
  const [preferences, setPreferences] = useState(() => readDeviceJson(
    NOTIFICATION_PREFS_KEY,
    { enabled: true, permission: "unknown", rationaleShown: false },
  ));

  useEffect(() => {
    writeDeviceJson(NOTIFICATION_PREFS_KEY, preferences);
  }, [preferences]);

  useEffect(() => {
    if (!isTauri || !dataReady) return undefined;
    let cancelled = false;
    import("@tauri-apps/plugin-notification")
      .then(({ isPermissionGranted }) => isPermissionGranted())
      .then((granted) => {
        if (cancelled) return;
        setPreferences((current) => ({
          ...current,
          permission: resolveNotificationPermission(current.permission, granted),
        }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dataReady, isTauri]);

  useEffect(() => {
    if (!isTauri || !dataReady) return undefined;
    let cancelled = false;
    let timer;
    async function reconcile() {
      try {
        const plugin = await import("@tauri-apps/plugin-notification");
        const previousIds = readDeviceJson(NOTIFICATION_IDS_KEY, []);
        const active = preferences.enabled && preferences.permission === "granted";
        const plan = planNotificationReconcile({
          desired: active ? getDesiredTaskNotifications(tasksByDate) : [],
          preferences,
          previousIds,
        });
        if (plan.cancelIds.length) await plugin.cancel(plan.cancelIds);
        if (cancelled) return;
        for (const item of plan.send) {
          const payload = createNotificationPayload(item);
          plugin.sendNotification({
            ...payload,
            schedule: plugin.Schedule.at(payload.scheduleAt),
          });
        }
        writeDeviceJson(NOTIFICATION_IDS_KEY, plan.storedIds);
      } catch {
        // Notifications are supplemental and must never block task saving.
      }
    }
    timer = window.setTimeout(reconcile, 300);
    const handleFocus = () => reconcile();
    window.addEventListener("focus", handleFocus);
    const crossDayTimer = window.setInterval(reconcile, 60 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearInterval(crossDayTimer);
      window.removeEventListener("focus", handleFocus);
    };
  }, [
    dataReady,
    isTauri,
    preferences.enabled,
    preferences.permission,
    tasksByDate,
  ]);

  useEffect(() => {
    if (!isTauri) return undefined;
    let unlisten;
    import("@tauri-apps/plugin-notification")
      .then(({ onAction }) => onAction(async (notification) => {
        const target = extractNotificationTarget(notification);
        if (!target) return;
        const currentWindow = getCurrentWindow();
        try {
          await currentWindow.unminimize();
          await currentWindow.show();
          await currentWindow.setFocus();
        } catch {
          // Window may not be ready; ignore.
        }
        onNotificationClick?.(target);
      }))
      .then((cleanup) => {
        unlisten = cleanup;
      })
      .catch(() => {});
    return () => unlisten?.();
  }, [isTauri, onNotificationClick]);

  return { preferences, setPreferences };
}
