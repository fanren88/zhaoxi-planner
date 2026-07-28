import { normalizePlannerSnapshot } from "./plannerStore.js";

export const BACKUP_FORMAT = "com.zhaoxi.planner.backup";
export const BACKUP_VERSION = 2;

function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function validateTask(task, { allowCategory = false, categoryIds = new Set() } = {}) {
  const validBase = isRecord(task)
    && typeof task.id === "string"
    && Boolean(task.id.trim())
    && typeof task.title === "string"
    && Boolean(task.title.trim())
    && typeof task.completed === "boolean";
  if (!validBase) return false;
  if (!Object.hasOwn(task, "categoryId")) return true;
  return allowCategory
    && typeof task.categoryId === "string"
    && categoryIds.has(task.categoryId);
}

function validateTaskMap(taskMap, categoryIds) {
  return isRecord(taskMap)
    && Object.values(taskMap).every(
      (tasks) => Array.isArray(tasks) && tasks.every(
        (task) => validateTask(task, { allowCategory: true, categoryIds }),
      ),
    );
}

function validatePeriodPlans(periodPlans) {
  if (!isRecord(periodPlans)) return false;
  return ["week", "month", "year"].every((period) => {
    const plans = periodPlans[period];
    if (!isRecord(plans)) return false;
    return Object.values(plans).every((plan) => (
      isRecord(plan)
      && typeof plan.note === "string"
      && Array.isArray(plan.tasks)
      && plan.tasks.every((task) => validateTask(task))
    ));
  });
}

function validateCategories(categories, required) {
  if (categories === undefined) return !required;
  if (!Array.isArray(categories)) return false;
  const ids = new Set();
  const names = new Set();
  return categories.every((category) => {
    if (
      !isRecord(category)
      || typeof category.id !== "string"
      || !category.id.trim()
      || typeof category.name !== "string"
      || !category.name.trim()
      || category.name.trim().length > 20
      || typeof category.createdAt !== "string"
      || !category.createdAt
    ) {
      return false;
    }
    const comparableName = category.name.trim().toLocaleLowerCase();
    if (ids.has(category.id) || names.has(comparableName)) return false;
    ids.add(category.id);
    names.add(comparableName);
    return true;
  });
}

function validateGoals(goals) {
  return Array.isArray(goals) && goals.every((goal) => (
    isRecord(goal)
    && typeof goal.id === "string"
    && Boolean(goal.id.trim())
    && typeof goal.title === "string"
    && Boolean(goal.title.trim())
    && ["active", "achieved"].includes(goal.status)
  ));
}

export function isValidPlannerSnapshot(snapshot, { requireCategories = false } = {}) {
  if (!isRecord(snapshot) || !validateCategories(snapshot.categories, requireCategories)) {
    return false;
  }
  const categoryIds = new Set((snapshot.categories || []).map((category) => category.id));
  return validateTaskMap(snapshot.dailyTasks, categoryIds)
    && isRecord(snapshot.dailyNotes)
    && Object.values(snapshot.dailyNotes).every((note) => typeof note === "string")
    && validatePeriodPlans(snapshot.periodPlans)
    && validateGoals(snapshot.goals)
    && isRecord(snapshot.weekReviews)
    && Object.values(snapshot.weekReviews).every((review) => typeof review === "string")
    && isRecord(snapshot.settings);
}

export function createPlannerBackup(snapshot, exportedAt = new Date().toISOString()) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    data: normalizePlannerSnapshot(snapshot),
  };
}

export function serializePlannerBackup(snapshot, exportedAt) {
  return `${JSON.stringify(createPlannerBackup(snapshot, exportedAt), null, 2)}\n`;
}

export function parsePlannerBackup(contents, fallbackSnapshot = {}) {
  let backup;
  try {
    backup = JSON.parse(contents);
  } catch {
    throw new Error("所选文件不是有效的朝夕备份");
  }

  if (!isRecord(backup) || backup.format !== BACKUP_FORMAT) {
    throw new Error("所选文件不是朝夕备份");
  }
  if (!Number.isInteger(backup.version) || backup.version < 1) {
    throw new Error("备份格式版本无效");
  }
  if (backup.version > BACKUP_VERSION) {
    throw new Error("这个备份由更新版本的朝夕创建，请先升级应用");
  }
  if (typeof backup.exportedAt !== "string" || !backup.exportedAt) {
    throw new Error("备份缺少导出时间");
  }
  if (!isValidPlannerSnapshot(backup.data, { requireCategories: backup.version >= 2 })) {
    throw new Error("备份内容不完整或已经损坏");
  }

  const migratedData = backup.version === 1
    ? { ...backup.data, categories: [] }
    : backup.data;
  return {
    backup,
    snapshot: normalizePlannerSnapshot(migratedData, fallbackSnapshot),
  };
}

export function plannerBackupFileName(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `朝夕备份-${year}-${month}-${day}.json`;
}

export function summarizePlannerSnapshot(snapshot) {
  const dailyTaskCount = Object.values(snapshot.dailyTasks || {})
    .reduce((count, tasks) => count + tasks.length, 0);
  const periodTaskCount = ["week", "month", "year"]
    .flatMap((period) => Object.values(snapshot.periodPlans?.[period] || {}))
    .reduce((count, plan) => count + (plan.tasks?.length || 0), 0);
  return {
    goalCount: snapshot.goals?.length || 0,
    taskCount: dailyTaskCount + periodTaskCount,
  };
}
