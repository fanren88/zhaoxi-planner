export const SYNC_INTERVAL_MS = 30_000;
export const SYNC_AFTER_SAVE_DELAY_MS = 1_200;
export const SYNC_RETRY_DELAY_MS = 500;

export function shouldAttemptICloudSync({ dataReady, enabled, isTauri }) {
  return Boolean(isTauri && dataReady && enabled);
}

export function createSyncGate() {
  let syncing = false;
  let queued = false;
  return {
    tryBegin() {
      if (syncing) {
        queued = true;
        return "queue";
      }
      syncing = true;
      queued = false;
      return "run";
    },
    finish() {
      syncing = false;
      const shouldRetry = queued;
      queued = false;
      return shouldRetry;
    },
  };
}

export function statusForSyncError(error, online) {
  if (!online) return { error: "", phase: "offline" };
  return {
    error: error instanceof Error ? error.message : String(error),
    phase: "error",
  };
}

export function createInitialSyncStatus({ isTauri, online }) {
  return {
    availability: isTauri ? "checking" : "unsupported",
    error: "",
    lastSyncedAt: "",
    location: "",
    phase: online ? "idle" : "offline",
  };
}

export function statusFromInitialContext(context, syncState) {
  return {
    availability: context.available ? "available" : "unavailable",
    lastSyncedAt: syncState?.lastSyncedAt || "",
    location: context.location || "",
  };
}

export function getSyncCommitEffects(result) {
  const effects = [];
  if (result.kind === "pull" || result.kind === "merge") effects.push("restore");
  if (result.envelope) effects.push("writeFile");
  effects.push("writeState");
  return effects;
}
