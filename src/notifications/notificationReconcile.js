export function resolveNotificationPermission(currentPermission, granted) {
  return granted
    ? "granted"
    : (currentPermission === "denied" ? "denied" : "not-granted");
}

export function planNotificationReconcile({ desired = [], preferences, previousIds = [] }) {
  const cancelIds = [...(previousIds || [])];
  const active = Boolean(
    preferences?.enabled && preferences?.permission === "granted",
  );
  if (!active) {
    return { cancelIds, send: [], storedIds: [] };
  }
  return {
    cancelIds,
    send: desired,
    storedIds: desired.map((item) => item.id),
  };
}

export function createNotificationPayload(item) {
  return {
    id: item.id,
    title: "朝夕",
    body: item.title,
    scheduleAt: item.at,
    sound: "default",
    autoCancel: true,
    extra: {
      source: "zhaoxi-task",
      taskId: item.taskId,
      dateKey: item.dateKey,
    },
  };
}

export function extractNotificationTarget(notification) {
  const dateKey = notification?.extra?.dateKey;
  const taskId = notification?.extra?.taskId;
  if (!dateKey || !taskId) return null;
  return { dateKey, taskId };
}
