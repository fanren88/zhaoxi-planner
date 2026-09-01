import { isValidPlannerSnapshot } from "./backup.js";
import { normalizePlannerSnapshot } from "./plannerStore.js";

export const ICLOUD_SYNC_FORMAT = "com.zhaoxi.planner.icloud-sync";
export const ICLOUD_SYNC_STATE_FORMAT = "com.zhaoxi.planner.icloud-sync-state";
export const ICLOUD_SYNC_VERSION = 3;

const MISSING = Symbol("missing");

function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

export function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function plannerSnapshotHash(snapshot) {
  return stableStringify(normalizePlannerSnapshot(snapshot));
}

function valuesEqual(left, right) {
  if (left === MISSING || right === MISSING) return left === right;
  return stableStringify(left) === stableStringify(right);
}

function isIdCollection(...arrays) {
  return arrays.some((items) => items.length > 0)
    && arrays.every((items) => items.every(
      (item) => isRecord(item) && typeof item.id === "string" && item.id,
    ));
}

function mergeIdCollection(base, local, remote, preferRemote) {
  const toMap = (items) => new Map(items.map((item) => [item.id, item]));
  const baseMap = toMap(base);
  const localMap = toMap(local);
  const remoteMap = toMap(remote);
  const preferredOrder = (preferRemote ? remote : local).map((item) => item.id);
  const otherOrder = (preferRemote ? local : remote).map((item) => item.id);
  const ids = [...new Set([...preferredOrder, ...otherOrder, ...baseMap.keys()])];

  return ids.flatMap((id) => {
    const merged = mergeNode(
      baseMap.has(id) ? baseMap.get(id) : MISSING,
      localMap.has(id) ? localMap.get(id) : MISSING,
      remoteMap.has(id) ? remoteMap.get(id) : MISSING,
      preferRemote,
    );
    return merged === MISSING ? [] : [merged];
  });
}

function mergeNode(base, local, remote, preferRemote) {
  if (valuesEqual(local, remote)) return local === MISSING ? MISSING : cloneJson(local);
  if (valuesEqual(local, base)) return remote === MISSING ? MISSING : cloneJson(remote);
  if (valuesEqual(remote, base)) return local === MISSING ? MISSING : cloneJson(local);

  if (Array.isArray(local) && Array.isArray(remote)) {
    const baseArray = Array.isArray(base) ? base : [];
    if (isIdCollection(baseArray, local, remote)) {
      return mergeIdCollection(baseArray, local, remote, preferRemote);
    }
    return cloneJson(preferRemote ? remote : local);
  }

  if (isRecord(local) && isRecord(remote)) {
    const baseRecord = isRecord(base) ? base : {};
    const keys = new Set([
      ...Object.keys(baseRecord),
      ...Object.keys(local),
      ...Object.keys(remote),
    ]);
    const merged = {};
    for (const key of keys) {
      const value = mergeNode(
        Object.hasOwn(baseRecord, key) ? baseRecord[key] : MISSING,
        Object.hasOwn(local, key) ? local[key] : MISSING,
        Object.hasOwn(remote, key) ? remote[key] : MISSING,
        preferRemote,
      );
      if (value !== MISSING) merged[key] = value;
    }
    return merged;
  }

  const preferred = preferRemote ? remote : local;
  return preferred === MISSING ? MISSING : cloneJson(preferred);
}

export function mergePlannerSnapshots(baseSnapshot, localSnapshot, remoteSnapshot, preferRemote) {
  const merged = mergeNode(
    baseSnapshot || {},
    localSnapshot || {},
    remoteSnapshot || {},
    preferRemote,
  );
  const referencedCategoryIds = new Set(
    [
      ...Object.values(merged?.dailyTasks || {}).flat(),
      ...(merged?.recurrenceRules || []),
      ...(merged?.inboxTasks || []),
    ]
      .map((item) => item?.categoryId)
      .filter(Boolean),
  );
  const mergedCategories = Array.isArray(merged?.categories) ? merged.categories : [];
  const mergedCategoryIds = new Set(mergedCategories.map((category) => category.id));
  const categorySources = [
    ...(preferRemote ? [remoteSnapshot, localSnapshot] : [localSnapshot, remoteSnapshot]),
    baseSnapshot,
  ];
  for (const categoryId of referencedCategoryIds) {
    if (mergedCategoryIds.has(categoryId)) continue;
    const category = categorySources
      .flatMap((snapshot) => snapshot?.categories || [])
      .find((item) => item.id === categoryId);
    if (category) {
      mergedCategories.push(cloneJson(category));
      mergedCategoryIds.add(categoryId);
    }
  }
  merged.categories = mergedCategories;
  const recurrenceSources = [
    ...(localSnapshot?.recurrenceRules || []),
    ...(remoteSnapshot?.recurrenceRules || []),
  ];
  merged.recurrenceRules = (merged.recurrenceRules || []).map((rule) => {
    const throughDates = recurrenceSources
      .filter((item) => item.id === rule.id)
      .map((item) => item.materializedThrough)
      .filter(Boolean);
    return throughDates.length
      ? { ...rule, materializedThrough: throughDates.sort().at(-1) }
      : rule;
  });
  return normalizePlannerSnapshot(merged);
}

export function hasPlannerContent(snapshot) {
  const dailyTaskCount = Object.values(snapshot?.dailyTasks || {})
    .reduce((count, tasks) => count + tasks.length, 0);
  const periodTaskCount = ["week", "month", "year"]
    .flatMap((period) => Object.values(snapshot?.periodPlans?.[period] || {}))
    .reduce((count, plan) => count + (plan.tasks?.length || 0), 0);
  return dailyTaskCount > 0
    || periodTaskCount > 0
    || (snapshot?.inboxTasks || []).length > 0
    || (snapshot?.recurrenceRules || []).length > 0
    || Object.keys(snapshot?.dailyNotes || {}).length > 0
    || (snapshot?.goals || []).length > 0
    || Object.keys(snapshot?.weekReviews || {}).length > 0;
}

export function createICloudSyncEnvelope(
  snapshot,
  {
    deviceId,
    revision = 1,
    updatedAt = new Date().toISOString(),
  },
) {
  return {
    format: ICLOUD_SYNC_FORMAT,
    version: ICLOUD_SYNC_VERSION,
    revision,
    updatedAt,
    deviceId,
    data: normalizePlannerSnapshot(snapshot),
  };
}

export function serializeICloudSyncEnvelope(envelope) {
  return `${JSON.stringify(envelope, null, 2)}\n`;
}

export function parseICloudSyncEnvelope(contents) {
  let envelope;
  try {
    envelope = JSON.parse(contents);
  } catch {
    throw new Error("iCloud 中的同步文件无法读取");
  }
  if (!isRecord(envelope) || envelope.format !== ICLOUD_SYNC_FORMAT) {
    throw new Error("iCloud 中的文件不是朝夕同步数据");
  }
  if (envelope.version > ICLOUD_SYNC_VERSION) {
    throw new Error("iCloud 数据来自更新版本的朝夕，请先升级应用");
  }
  if (
    !Number.isInteger(envelope.version)
    || envelope.version < 1
    || !Number.isInteger(envelope.revision)
    || envelope.revision < 1
    || typeof envelope.updatedAt !== "string"
    || typeof envelope.deviceId !== "string"
    || !isValidPlannerSnapshot(envelope.data, {
      requireCategories: envelope.version >= 2,
      requireStageOneCollections: envelope.version >= 3,
    })
  ) {
    throw new Error("iCloud 中的同步数据不完整或已经损坏");
  }
  return { ...envelope, data: normalizePlannerSnapshot(envelope.data) };
}

export function parseICloudSyncState(contents) {
  if (!contents) return null;
  try {
    const state = JSON.parse(contents);
    if (
      state?.format !== ICLOUD_SYNC_STATE_FORMAT
      || !Number.isInteger(state?.version)
      || state.version < 1
      || state.version > ICLOUD_SYNC_VERSION
      || typeof state.deviceId !== "string"
      || !Number.isInteger(state.remoteRevision)
      || !isValidPlannerSnapshot(state.baseSnapshot)
    ) {
      return null;
    }
    return state;
  } catch {
    return null;
  }
}

function createSyncState(deviceId, remoteRevision, baseSnapshot, syncedAt) {
  return {
    format: ICLOUD_SYNC_STATE_FORMAT,
    version: ICLOUD_SYNC_VERSION,
    deviceId,
    remoteRevision,
    lastSyncedAt: syncedAt,
    baseSnapshot: normalizePlannerSnapshot(baseSnapshot),
  };
}

function parseTimestamp(value) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function reconcileICloudSync({
  deviceId,
  localChangedAt,
  localSnapshot,
  now = new Date().toISOString(),
  remoteEnvelope,
  syncState,
}) {
  const local = normalizePlannerSnapshot(localSnapshot);

  if (!remoteEnvelope) {
    const envelope = createICloudSyncEnvelope(local, { deviceId, revision: 1, updatedAt: now });
    return {
      kind: "push",
      snapshot: local,
      envelope,
      state: createSyncState(deviceId, envelope.revision, local, now),
    };
  }

  const remote = normalizePlannerSnapshot(remoteEnvelope.data);
  const remoteRevision = remoteEnvelope.revision;
  if (plannerSnapshotHash(local) === plannerSnapshotHash(remote)) {
    return {
      kind: "none",
      snapshot: local,
      state: createSyncState(deviceId, remoteRevision, remote, now),
    };
  }

  const validState = syncState && isValidPlannerSnapshot(syncState.baseSnapshot)
    ? syncState
    : null;
  if (!validState && !hasPlannerContent(local)) {
    return {
      kind: "pull",
      snapshot: remote,
      state: createSyncState(deviceId, remoteRevision, remote, now),
    };
  }

  const base = validState?.baseSnapshot || {};
  const baseHash = validState ? plannerSnapshotHash(base) : null;
  const localHash = plannerSnapshotHash(local);
  const remoteHash = plannerSnapshotHash(remote);

  if (validState && localHash === baseHash) {
    return {
      kind: "pull",
      snapshot: remote,
      state: createSyncState(deviceId, remoteRevision, remote, now),
    };
  }

  if (
    validState
    && validState.remoteRevision === remoteRevision
    && remoteHash === baseHash
  ) {
    const envelope = createICloudSyncEnvelope(local, {
      deviceId,
      revision: remoteRevision + 1,
      updatedAt: now,
    });
    return {
      kind: "push",
      snapshot: local,
      envelope,
      state: createSyncState(deviceId, envelope.revision, local, now),
    };
  }

  const preferRemote = parseTimestamp(remoteEnvelope.updatedAt) > parseTimestamp(localChangedAt);
  const merged = mergePlannerSnapshots(base, local, remote, preferRemote);
  const envelope = createICloudSyncEnvelope(merged, {
    deviceId,
    revision: remoteRevision + 1,
    updatedAt: now,
  });
  return {
    kind: "merge",
    snapshot: merged,
    envelope,
    state: createSyncState(deviceId, envelope.revision, merged, now),
  };
}
