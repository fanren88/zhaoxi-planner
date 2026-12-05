import { PRIORITY_VALUES } from "./priority.js";

const RECURRENCE_TYPES = new Set(["daily", "weekdays", "weekly", "monthly", "yearly"]);

function parseDateKey(dateKey) {
  const [year, month, day] = String(dateKey).split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function toDateKey(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function offsetDateKey(dateKey, days) {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

export function addMonthsToDateKey(dateKey, months) {
  const date = parseDateKey(dateKey);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0, 12).getDate();
  date.setDate(Math.min(day, lastDay));
  return toDateKey(date);
}

function weekdayNumber(date) {
  return date.getDay() === 0 ? 7 : date.getDay();
}

function occursOn(rule, dateKey) {
  const date = parseDateKey(dateKey);
  const start = parseDateKey(rule.startsOn);
  const weekday = weekdayNumber(date);
  if (rule.frequency === "daily") return true;
  if (rule.frequency === "weekdays") return weekday <= 5;
  if (rule.frequency === "weekly") return rule.weekdays.includes(weekday);
  if (rule.frequency === "monthly") {
    const targetDay = start.getDate();
    const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0, 12).getDate();
    return date.getDate() === Math.min(targetDay, lastDay);
  }
  if (rule.frequency === "yearly") {
    const targetMonth = start.getMonth();
    if (date.getMonth() !== targetMonth) return false;
    const lastDay = new Date(date.getFullYear(), targetMonth + 1, 0, 12).getDate();
    return date.getDate() === Math.min(start.getDate(), lastDay);
  }
  return false;
}

export function normalizeRecurrenceRule(rule) {
  if (!rule || typeof rule !== "object") return null;
  if (typeof rule.id !== "string" || !rule.id.trim()) return null;
  if (typeof rule.title !== "string" || !rule.title.trim()) return null;
  if (!RECURRENCE_TYPES.has(rule.frequency)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.startsOn || "")) return null;
  const weekdays = [...new Set(
    (Array.isArray(rule.weekdays) ? rule.weekdays : [])
      .map(Number)
      .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7),
  )].sort((left, right) => left - right);
  if (rule.frequency === "weekly" && weekdays.length === 0) {
    weekdays.push(weekdayNumber(parseDateKey(rule.startsOn)));
  }
  return {
    id: rule.id,
    title: rule.title.trim(),
    frequency: rule.frequency,
    weekdays,
    startsOn: rule.startsOn,
    ...(typeof rule.endsOn === "string" && rule.endsOn >= rule.startsOn
      ? { endsOn: rule.endsOn }
      : {}),
    ...(typeof rule.time === "string" && /^\d{2}:\d{2}$/.test(rule.time)
      ? { time: rule.time }
      : {}),
    ...(typeof rule.categoryId === "string" && rule.categoryId
      ? { categoryId: rule.categoryId }
      : {}),
    ...(PRIORITY_VALUES.includes(rule.priority) ? { priority: rule.priority } : {}),
    materializedThrough: typeof rule.materializedThrough === "string"
      ? rule.materializedThrough
      : offsetDateKey(rule.startsOn, -1),
    createdAt: typeof rule.createdAt === "string" ? rule.createdAt : new Date(0).toISOString(),
    updatedAt: typeof rule.updatedAt === "string" ? rule.updatedAt : new Date(0).toISOString(),
  };
}

export function createRecurrenceRule({
  categoryId,
  endsOn,
  frequency,
  id,
  priority,
  startsOn,
  time,
  title,
  weekdays = [],
}, now = new Date().toISOString()) {
  const rule = normalizeRecurrenceRule({
    categoryId,
    createdAt: now,
    endsOn,
    frequency,
    id,
    priority,
    materializedThrough: offsetDateKey(startsOn, -1),
    startsOn,
    time,
    title,
    updatedAt: now,
    weekdays,
  });
  if (!rule) throw new Error("重复规则不完整");
  return rule;
}

export function recurringTaskId(ruleId, occurrenceDate) {
  return `recurrence:${ruleId}:${occurrenceDate}`;
}

export function getOccurrenceDates(ruleInput, throughDate) {
  const rule = normalizeRecurrenceRule(ruleInput);
  if (!rule || throughDate < rule.startsOn) return [];
  const lastDate = rule.endsOn && rule.endsOn < throughDate ? rule.endsOn : throughDate;
  const dates = [];
  for (let dateKey = rule.startsOn; dateKey <= lastDate; dateKey = offsetDateKey(dateKey, 1)) {
    if (occursOn(rule, dateKey)) dates.push(dateKey);
  }
  return dates;
}

function hasActiveDeletion(deletedRecords, entityType, entityId) {
  return deletedRecords.some((record) => (
    record.entityType === entityType
    && record.entityId === entityId
    && (!record.restoredAt || Date.parse(record.restoredAt) <= Date.parse(record.deletedAt))
  ));
}

export function materializeRecurrences(
  tasksByDate,
  recurrenceRules,
  throughDate,
  deletedRecords = [],
) {
  const nextTasks = Object.fromEntries(
    Object.entries(tasksByDate || {}).map(([dateKey, tasks]) => [dateKey, [...tasks]]),
  );
  const representedOccurrences = new Set(
    Object.values(nextTasks)
      .flat()
      .filter((task) => task?.recurrenceId && task?.occurrenceDate)
      .map((task) => `${task.recurrenceId}:${task.occurrenceDate}`),
  );
  const nextRules = [];
  let changedTasks = false;
  let changedRules = false;

  for (const input of recurrenceRules || []) {
    const rule = normalizeRecurrenceRule(input);
    if (!rule || hasActiveDeletion(deletedRecords, "recurrence-rule", rule.id)) {
      changedRules = true;
      continue;
    }
    const target = rule.endsOn && rule.endsOn < throughDate ? rule.endsOn : throughDate;
    for (const occurrenceDate of getOccurrenceDates(rule, target)) {
      const occurrenceKey = `${rule.id}:${occurrenceDate}`;
      const id = recurringTaskId(rule.id, occurrenceDate);
      if (
        representedOccurrences.has(occurrenceKey)
        || hasActiveDeletion(deletedRecords, "daily-task", id)
      ) continue;
      nextTasks[occurrenceDate] = [
        ...(nextTasks[occurrenceDate] || []),
        {
          id,
          title: rule.title,
          completed: false,
          recurrenceId: rule.id,
          occurrenceDate,
          ...(rule.time ? { time: rule.time } : {}),
          ...(rule.categoryId ? { categoryId: rule.categoryId } : {}),
          ...(rule.priority ? { priority: rule.priority } : {}),
        },
      ];
      representedOccurrences.add(occurrenceKey);
      changedTasks = true;
    }
    const materializedThrough = target > rule.materializedThrough ? target : rule.materializedThrough;
    const nextRule = { ...rule, materializedThrough };
    if (!changedRules && JSON.stringify(nextRule) !== JSON.stringify(input)) changedRules = true;
    nextRules.push(nextRule);
  }

  return { tasksByDate: nextTasks, recurrenceRules: nextRules, changedTasks, changedRules };
}

function shiftWeekdaysForDateMove(weekdays, sourceDateKey, targetDateKey) {
  const sourceWeekday = weekdayNumber(parseDateKey(sourceDateKey));
  const targetWeekday = weekdayNumber(parseDateKey(targetDateKey));
  const shift = (targetWeekday - sourceWeekday + 7) % 7;
  if (shift === 0) return [...weekdays].sort((left, right) => left - right);
  return [...new Set(
    weekdays.map((day) => (((day - 1 + shift) % 7) + 1)),
  )].sort((left, right) => left - right);
}

export function splitRecurringSeries({
  dateKey,
  task,
  updates = {},
  targetDateKey = dateKey,
  recurrenceRules,
  tasksByDate,
  deletedRecords = [],
  newRuleId,
  throughDate,
  now = new Date().toISOString(),
}) {
  const oldRule = (recurrenceRules || [])
    .map(normalizeRecurrenceRule)
    .find((rule) => rule.id === task?.recurrenceId);
  if (!oldRule) return null;
  const normalizedTargetDate = targetDateKey || dateKey;
  if (!normalizedTargetDate) return null;

  const boundary = task.occurrenceDate || dateKey;
  const oldRuleUpdated = {
    ...oldRule,
    endsOn: offsetDateKey(boundary, -1),
    updatedAt: now,
  };

  const baseNextRule = { ...oldRule };
  if (oldRule.frequency === "weekly" && oldRule.weekdays.length) {
    baseNextRule.weekdays = shiftWeekdaysForDateMove(
      oldRule.weekdays,
      task.occurrenceDate || dateKey,
      normalizedTargetDate,
    );
  }

  const nextRule = createRecurrenceRule({
    ...baseNextRule,
    ...updates,
    id: newRuleId,
    startsOn: normalizedTargetDate,
    endsOn: Object.hasOwn(updates, "endsOn") ? updates.endsOn : oldRule.endsOn,
    title: Object.hasOwn(updates, "title") ? updates.title : oldRule.title,
    time: Object.hasOwn(updates, "time") ? updates.time : oldRule.time,
    categoryId: Object.hasOwn(updates, "categoryId")
      ? updates.categoryId
      : oldRule.categoryId,
    priority: Object.hasOwn(updates, "priority")
      ? updates.priority
      : oldRule.priority,
  }, now);

  const retainedTasks = Object.fromEntries(
    Object.entries(tasksByDate || {}).map(([taskDateKey, tasks]) => [
      taskDateKey,
      (tasks || []).filter((item) => !(
        item.recurrenceId === oldRule.id
        && (item.occurrenceDate || taskDateKey) >= boundary
      )),
    ]),
  );

  const materializeTarget = throughDate
    ?? (oldRule.materializedThrough > addMonthsToDateKey(normalizedTargetDate, 12)
      ? oldRule.materializedThrough
      : addMonthsToDateKey(normalizedTargetDate, 12));
  const materialized = materializeRecurrences(
    retainedTasks,
    [nextRule],
    materializeTarget,
    deletedRecords,
  );

  return {
    tasksByDate: materialized.tasksByDate,
    recurrenceRules: [
      ...(recurrenceRules || []).filter((rule) => rule.id !== oldRule.id),
      ...(boundary > oldRule.startsOn ? [oldRuleUpdated] : []),
      ...materialized.recurrenceRules,
    ],
  };
}

export function deleteRecurringSeriesFuture({
  dateKey,
  task,
  recurrenceRules,
  tasksByDate,
  deletedRecords = [],
  now = new Date().toISOString(),
  entityId,
}) {
  const rule = (recurrenceRules || [])
    .map(normalizeRecurrenceRule)
    .find((item) => item.id === task?.recurrenceId);
  if (!rule) return null;
  const boundary = task.occurrenceDate || dateKey;
  const affected = Object.entries(tasksByDate || {}).flatMap(([taskDateKey, tasks]) => (
    (tasks || [])
      .filter((item) => (
        item.recurrenceId === rule.id
        && (item.occurrenceDate || taskDateKey) >= boundary
      ))
      .map((item) => ({ dateKey: taskDateKey, task: item }))
  ));
  const retainedTasks = Object.fromEntries(
    Object.entries(tasksByDate || {}).map(([taskDateKey, tasks]) => [
      taskDateKey,
      (tasks || []).filter((item) => !(
        item.recurrenceId === rule.id
        && (item.occurrenceDate || taskDateKey) >= boundary
      )),
    ]),
  );
  const updatedRule = {
    ...rule,
    endsOn: offsetDateKey(boundary, -1),
    updatedAt: now,
  };
  const nextRecurrenceRules = (recurrenceRules || []).map((item) => (
    item.id === rule.id ? updatedRule : item
  ));
  return {
    tasksByDate: retainedTasks,
    recurrenceRules: nextRecurrenceRules,
    deletedRecordOrigin: { dateKey: boundary, recurrenceId: rule.id },
    deletedRecordEntityId: entityId || `${rule.id}:${boundary}`,
    deletedRecordPayload: { rule, tasks: affected },
    affectedTasks: affected,
  };
}

export function restoreRecurringSeries({
  record,
  recurrenceRules,
  tasksByDate,
  deletedRecords = [],
  categoryIds = [],
  throughDate,
}) {
  const payload = record?.payload || {};
  const restoredRule = payload.rule ? normalizeRecurrenceRule(payload.rule) : null;
  if (!restoredRule) return null;
  const categorySet = new Set(categoryIds);
  const sanitizedRule = categorySet.has(restoredRule.categoryId)
    ? restoredRule
    : (() => {
      const next = { ...restoredRule };
      delete next.categoryId;
      return next;
    })();

  const rulesWithoutOld = (recurrenceRules || []).filter((item) => item.id !== sanitizedRule.id);
  const restoredTasks = {};
  for (const item of payload.tasks || []) {
    if (!item?.task) continue;
    const restoredTask = { ...item.task };
    if (restoredTask.categoryId && !categorySet.has(restoredTask.categoryId)) {
      delete restoredTask.categoryId;
    }
    if (!(restoredTasks[item.dateKey] || []).some((entry) => entry.id === restoredTask.id)) {
      restoredTasks[item.dateKey] = [...(restoredTasks[item.dateKey] || []), restoredTask];
    }
  }

  const mergedTasksByDate = Object.fromEntries(
    Object.entries(tasksByDate || {}).map(([dateKey, tasks]) => [
      dateKey,
      [...(tasks || [])],
    ]),
  );
  for (const [dateKey, tasks] of Object.entries(restoredTasks)) {
    const existing = mergedTasksByDate[dateKey] || [];
    const existingIds = new Set(existing.map((task) => task.id));
    mergedTasksByDate[dateKey] = [
      ...existing,
      ...tasks.filter((task) => !existingIds.has(task.id)),
    ];
  }

  const target = throughDate
    && throughDate > addMonthsToDateKey(sanitizedRule.startsOn, 12)
    ? throughDate
    : addMonthsToDateKey(sanitizedRule.startsOn, 12);
  const materialized = materializeRecurrences(
    mergedTasksByDate,
    [sanitizedRule],
    target,
    deletedRecords,
  );

  return {
    tasksByDate: materialized.tasksByDate,
    recurrenceRules: [...rulesWithoutOld, ...materialized.recurrenceRules],
  };
}

export function recurrenceLabel(ruleInput) {
  const rule = normalizeRecurrenceRule(ruleInput);
  if (!rule) return "不重复";
  if (rule.frequency === "daily") return "每天";
  if (rule.frequency === "weekdays") return "每个工作日";
  if (rule.frequency === "monthly") return "每月同一天";
  if (rule.frequency === "yearly") return "每年同一月日";
  const labels = ["", "一", "二", "三", "四", "五", "六", "日"];
  return `每周 ${rule.weekdays.map((day) => `周${labels[day]}`).join("、")}`;
}
