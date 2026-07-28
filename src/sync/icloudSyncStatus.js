function pad(number) {
  return String(number).padStart(2, "0");
}

export function isBrowserOnline() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

export function formatICloudSyncTimestamp(value, now = new Date()) {
  const timestamp = new Date(value);
  if (!value || Number.isNaN(timestamp.getTime())) return "";

  const time = `${pad(timestamp.getHours())}:${pad(timestamp.getMinutes())}`;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTimestamp = new Date(
    timestamp.getFullYear(),
    timestamp.getMonth(),
    timestamp.getDate(),
  );
  const dayDifference = Math.round(
    (startOfToday.getTime() - startOfTimestamp.getTime()) / 86_400_000,
  );

  if (dayDifference === 0) return `今天 ${time}`;
  if (dayDifference === 1) return `昨天 ${time}`;
  if (timestamp.getFullYear() === now.getFullYear()) {
    return `${timestamp.getMonth() + 1}月${timestamp.getDate()}日 ${time}`;
  }
  return `${timestamp.getFullYear()}年${timestamp.getMonth() + 1}月${timestamp.getDate()}日 ${time}`;
}

export function getICloudSyncPresentation({
  enabled,
  isTauri,
  status,
  now = new Date(),
}) {
  if (!isTauri) {
    return {
      canRetry: false,
      detail: "iCloud 自动同步仅在 macOS 桌面版中可用。",
      label: "仅桌面版",
      tone: "muted",
    };
  }

  if (status.availability === "checking") {
    return {
      canRetry: false,
      detail: "正在检查这台 Mac 的 iCloud Drive 状态…",
      label: "正在检查",
      tone: "syncing",
    };
  }

  if (!enabled) {
    return {
      canRetry: false,
      detail: "换电脑后，在新 Mac 上登录同一 Apple 账户并开启此项，已有记录会自动恢复。",
      label: "未开启",
      tone: "muted",
    };
  }

  if (status.phase === "syncing") {
    return {
      canRetry: false,
      detail: "正在检查另一台电脑上的修改…",
      label: "正在同步",
      tone: "syncing",
    };
  }

  if (status.phase === "offline") {
    return {
      canRetry: false,
      detail: "当前离线，修改会先保存在本机，联网后自动同步。",
      label: "离线",
      tone: "offline",
    };
  }

  if (status.phase === "error" || status.availability === "unavailable") {
    return {
      canRetry: true,
      detail: status.error || "无法访问 iCloud Drive，请检查系统设置后重试。",
      label: "同步失败",
      tone: "error",
    };
  }

  const lastSyncedAt = formatICloudSyncTimestamp(status.lastSyncedAt, now);
  return {
    canRetry: false,
    detail: `同步文件保存在 ${status.location || "iCloud Drive/朝夕"}。`,
    label: lastSyncedAt ? `上次同步 ${lastSyncedAt}` : "等待同步",
    tone: status.phase === "success" ? "success" : "muted",
  };
}
