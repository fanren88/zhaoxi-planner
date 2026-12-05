import { normalizePlannerSnapshot } from "./plannerStore.js";
import { PRIORITY_VALUES } from "./priority.js";

export const BACKUP_FORMAT = "com.zhaoxi.planner.backup";
export const BACKUP_VERSION = 3;

function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isValidTime(value) {
  if (typeof value !== "string" || value.length !== 5 || value[2] !== ":") return false;
  const hours = Number(value.slice(0, 2));
  const minutes = Number(value.slice(3, 5));
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

function validateTask(task, { allowCategory = false, categoryIds = new Set() } = {}) {
  const validBase = isRecord(task)
    && typeof task.id === "string"
    && Boolean(task.id.trim())
    && typeof task.title === "string"
    && Boolean(task.title.trim())
    && typeof task.completed === "boolean";
  if (!validBase) return false;
  if (
    Object.hasOwn(task, "recurrenceId")
    && (typeof task.recurrenceId !== "string" || !task.recurrenceId)
  ) return false;
  if (
    Object.hasOwn(task, "occurrenceDate")
    && !/^\d{4}-\d{2}-\d{2}$/.test(task.occurrenceDate)
  ) return false;
  if (Object.hasOwn(task, "priority") && !PRIORITY_VALUES.includes(task.priority)) return false;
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

function validateRecurrenceRules(rules, categoryIds, required) {
  if (rules === undefined) return !required;
  if (!Array.isArray(rules)) return false;
  const seenIds = new Set();
  return rules.every((rule) => {
    if (
      !isRecord(rule)
      || typeof rule.id !== "string"
      || !rule.id
      || typeof rule.title !== "string"
      || !rule.title.trim()
      || !["daily", "weekdays", "weekly", "monthly", "yearly"].includes(rule.frequency)
      || !/^\d{4}-\d{2}-\d{2}$/.test(rule.startsOn)
      || typeof rule.materializedThrough !== "string"
      || !/^\d{4}-\d{2}-\d{2}$/.test(rule.materializedThrough)
      || (rule.materializedThrough < rule.startsOn)
      || (rule.endsOn !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(rule.endsOn))
      || (rule.endsOn && rule.endsOn < rule.startsOn)
      || (rule.time !== undefined && !isValidTime(rule.time))
      || (rule.categoryId && !categoryIds.has(rule.categoryId))
      || (rule.priority !== undefined && !PRIORITY_VALUES.includes(rule.priority))
    ) {
      return false;
    }
    if (rule.frequency === "weekly") {
      if (!Array.isArray(rule.weekdays) || rule.weekdays.length === 0) return false;
      if (!rule.weekdays.every((day) => Number.isInteger(day) && day >= 1 && day <= 7)) return false;
    }
    if (seenIds.has(rule.id)) return false;
    seenIds.add(rule.id);
    return true;
  });
}

function validateInboxTasks(tasks, categoryIds, required) {
  if (tasks === undefined) return !required;
  if (!Array.isArray(tasks)) return false;
  const seenIds = new Set();
  return tasks.every((task) => {
    if (
      !isRecord(task)
      || typeof task.id !== "string"
      || !task.id
      || typeof task.title !== "string"
      || !task.title.trim()
      || (task.categoryId && !categoryIds.has(task.categoryId))
      || (task.priority !== undefined && !PRIORITY_VALUES.includes(task.priority))
      || (task.note !== undefined && typeof task.note !== "string")
      || (task.targetDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(task.targetDate))
    ) {
      return false;
    }
    if (seenIds.has(task.id)) return false;
    seenIds.add(task.id);
    return true;
  });
}

function validateDeletedRecords(records, required) {
  if (records === undefined) return !required;
  if (!Array.isArray(records)) return false;
  const seenIds = new Set();
  const allowedEntityTypes = new Set([
    "daily-task",
    "period-task",
    "long-term-goal",
    "inbox-task",
    "recurrence-series",
    "recurrence-rule",
  ]);
  return records.every((record) => {
    if (
      !isRecord(record)
      || typeof record.id !== "string"
      || !record.id
      || typeof record.entityType !== "string"
      || !allowedEntityTypes.has(record.entityType)
      || typeof record.entityId !== "string"
      || !record.entityId
      || typeof record.deletedAt !== "string"
      || !record.deletedAt
      || (record.restoredAt !== undefined && typeof record.restoredAt !== "string")
      || (record.visible !== undefined && typeof record.visible !== "boolean")
    ) {
      return false;
    }
    if (seenIds.has(record.id)) return false;
    seenIds.add(record.id);
    return true;
  });
}

export function isValidPlannerSnapshot(
  snapshot,
  { requireCategories = false, requireStageOneCollections = false } = {},
) {
  if (!isRecord(snapshot) || !validateCategories(snapshot.categories, requireCategories)) {
    return false;
  }
  const categoryIds = new Set((snapshot.categories || []).map((category) => category.id));
  return validateTaskMap(snapshot.dailyTasks, categoryIds)
    && validateRecurrenceRules(
      snapshot.recurrenceRules,
      categoryIds,
      requireStageOneCollections,
    )
    && validateInboxTasks(snapshot.inboxTasks, categoryIds, requireStageOneCollections)
    && validateDeletedRecords(snapshot.deletedRecords, requireStageOneCollections)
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
  if (!isValidPlannerSnapshot(backup.data, {
    requireCategories: backup.version >= 2,
    requireStageOneCollections: backup.version >= 3,
  })) {
    throw new Error("备份内容不完整或已经损坏");
  }

  const migratedData = {
    ...backup.data,
    ...(backup.version === 1 ? { categories: [] } : {}),
    ...(backup.version < 3
      ? { recurrenceRules: [], inboxTasks: [], deletedRecords: [] }
      : {}),
  };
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
    taskCount: dailyTaskCount + periodTaskCount + (snapshot.inboxTasks?.length || 0),
  };
}
