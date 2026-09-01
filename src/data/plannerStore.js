import { invoke } from "@tauri-apps/api/core";
import { normalizeCategories } from "./categories.js";
import { applyActiveDeletions, purgeExpiredDeletedRecords } from "./deletedRecords.js";
import { normalizeLongTermGoals } from "./goals.js";
import { normalizeRecurrenceRule } from "./recurrence.js";

const LEGACY_KEYS = {
  dailyTasks: "zhaoxi.daily-tasks.v1",
  dailyNotes: "zhaoxi.daily-notes.v1",
  periodPlans: "zhaoxi.period-plans.v1",
  goals: "zhaoxi.goals.v1",
  categories: "zhaoxi.categories.v1",
  recurrenceRules: "zhaoxi.recurrence-rules.v1",
  inboxTasks: "zhaoxi.inbox-tasks.v1",
  deletedRecords: "zhaoxi.deleted-records.v1",
  weekReviews: "zhaoxi.week-reviews.v1",
  settings: "zhaoxi.settings.v1",
};
const PERIOD_TYPES = ["week", "month", "year"];
export const DEFAULT_SETTINGS = { showCompletedTasks: true, theme: "auto" };
export const THEME_CHOICES = ["auto", "light", "dark"];

export function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function readLocalJson(key, fallbackValue) {
  try {
    const storedValue = window.localStorage.getItem(key);
    return storedValue ? JSON.parse(storedValue) : fallbackValue;
  } catch {
    return fallbackValue;
  }
}

function isLegacyPlan(plan) {
  return Boolean(
    plan
    && typeof plan === "object"
    && ("periodKey" in plan || "note" in plan || "tasks" in plan || "title" in plan),
  );
}

function normalizePlan(plan, periodKey) {
  return {
    ...plan,
    periodKey,
    note: plan?.note || "",
    tasks: Array.isArray(plan?.tasks) ? plan.tasks : [],
  };
}

export function normalizePeriodPlans(periodPlans = {}, fallbackPeriodPlans = {}) {
  return Object.fromEntries(PERIOD_TYPES.map((periodType) => {
    const storedPlans = periodPlans?.[periodType];
    const fallbackPlans = fallbackPeriodPlans?.[periodType] || {};

    if (isLegacyPlan(storedPlans)) {
      const fallbackKey = Object.keys(fallbackPlans)[0];
      const periodKey = storedPlans.periodKey || fallbackKey;
      return [periodType, periodKey ? { [periodKey]: normalizePlan(storedPlans, periodKey) } : {}];
    }

    if (!storedPlans || typeof storedPlans !== "object") return [periodType, {}];
    return [periodType, Object.fromEntries(
      Object.entries(storedPlans).map(([periodKey, plan]) => [
        periodKey,
        normalizePlan(plan, periodKey),
      ]),
    )];
  }));
}

function normalizeSettings(settings) {
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  if (!THEME_CHOICES.includes(merged.theme)) merged.theme = DEFAULT_SETTINGS.theme;
  if (typeof merged.showCompletedTasks !== "boolean") {
    merged.showCompletedTasks = DEFAULT_SETTINGS.showCompletedTasks;
  }
  return merged;
}

export function normalizePlannerSnapshot(snapshot, fallbackSnapshot = {}) {
  const categories = normalizeCategories(snapshot?.categories || fallbackSnapshot?.categories);
  const categoryIds = new Set(categories.map((category) => category.id));
  const dailyTasksRaw = Object.fromEntries(
    Object.entries(snapshot?.dailyTasks || {}).map(([dateKey, tasks]) => [
      dateKey,
      (Array.isArray(tasks) ? tasks : []).map((task) => {
        if (!task?.categoryId || categoryIds.has(task.categoryId)) return task;
        const nextTask = { ...task };
        delete nextTask.categoryId;
        return nextTask;
      }),
    ]),
  );
  // Drop empty task arrays so they don't accumulate as long-term noise.
  const dailyTasks = Object.fromEntries(
    Object.entries(dailyTasksRaw).filter(([, tasks]) => tasks.length > 0),
  );
  const recurrenceRules = (Array.isArray(snapshot?.recurrenceRules)
    ? snapshot.recurrenceRules
    : [])
    .map(normalizeRecurrenceRule)
    .filter(Boolean)
    .map((rule) => {
      if (!rule.categoryId || categoryIds.has(rule.categoryId)) return rule;
      const nextRule = { ...rule };
      delete nextRule.categoryId;
      return nextRule;
    });
  // Dedupe by ID — last one wins (relevant when both sides independently restored
  // the same series and pushed it to iCloud in the same revision).
  const seenRuleIds = new Set();
  const dedupedRecurrenceRules = [];
  for (const rule of recurrenceRules) {
    if (seenRuleIds.has(rule.id)) {
      const existingIndex = dedupedRecurrenceRules.findIndex((entry) => entry.id === rule.id);
      if (existingIndex >= 0) dedupedRecurrenceRules[existingIndex] = rule;
      continue;
    }
    seenRuleIds.add(rule.id);
    dedupedRecurrenceRules.push(rule);
  }
  const inboxTasks = (Array.isArray(snapshot?.inboxTasks) ? snapshot.inboxTasks : [])
    .filter((task) => (
      task
      && typeof task.id === "string"
      && task.id
      && typeof task.title === "string"
      && task.title.trim()
    ))
    .map((task) => {
      const normalized = { ...task, title: task.title.trim() };
      if (normalized.categoryId && !categoryIds.has(normalized.categoryId)) {
        delete normalized.categoryId;
      }
      return normalized;
    });
  const seenInboxIds = new Set();
  const dedupedInboxTasks = inboxTasks.filter((task) => {
    if (seenInboxIds.has(task.id)) return false;
    seenInboxIds.add(task.id);
    return true;
  });
  const deletedRecordsRaw = Array.isArray(snapshot?.deletedRecords)
    ? snapshot.deletedRecords.filter(
      (record) => (
        record
        && typeof record.id === "string"
        && typeof record.entityType === "string"
        && typeof record.entityId === "string"
        && typeof record.deletedAt === "string"
      ),
    )
    : [];
  const seenDeletedIds = new Set();
  const dedupedDeletedRecords = [];
  for (const record of deletedRecordsRaw) {
    if (seenDeletedIds.has(record.id)) {
      const existingIndex = dedupedDeletedRecords.findIndex((entry) => entry.id === record.id);
      if (existingIndex >= 0) {
        const existing = dedupedDeletedRecords[existingIndex];
        // Prefer the entry with a restoredAt (no longer active) to avoid
        // resurrecting a stale tombstone from an older revision.
        const candidateHasRestore = Boolean(record.restoredAt);
        const existingHasRestore = Boolean(existing.restoredAt);
        if (candidateHasRestore && !existingHasRestore) {
          dedupedDeletedRecords[existingIndex] = record;
        }
      }
      continue;
    }
    seenDeletedIds.add(record.id);
    dedupedDeletedRecords.push(record);
  }
  const deletedRecords = purgeExpiredDeletedRecords(dedupedDeletedRecords);
  return applyActiveDeletions({
    categories,
    dailyTasks,
    dailyNotes: snapshot?.dailyNotes || {},
    periodPlans: normalizePeriodPlans(snapshot?.periodPlans),
    goals: normalizeLongTermGoals(snapshot?.goals),
    recurrenceRules: dedupedRecurrenceRules,
    inboxTasks: dedupedInboxTasks,
    deletedRecords,
    weekReviews: snapshot?.weekReviews || {},
    settings: normalizeSettings({
      ...DEFAULT_SETTINGS,
      ...fallbackSnapshot?.settings,
      ...snapshot?.settings,
    }),
  });
}

export function loadInitialPlannerData(fallbackSnapshot) {
  if (typeof window === "undefined") return fallbackSnapshot;
  return {
    categories: normalizeCategories(
      readLocalJson(LEGACY_KEYS.categories, fallbackSnapshot.categories || []),
    ),
    recurrenceRules: readLocalJson(LEGACY_KEYS.recurrenceRules, []),
    inboxTasks: readLocalJson(LEGACY_KEYS.inboxTasks, []),
    deletedRecords: readLocalJson(LEGACY_KEYS.deletedRecords, []),
    dailyTasks: readLocalJson(LEGACY_KEYS.dailyTasks, fallbackSnapshot.dailyTasks),
    dailyNotes: readLocalJson(LEGACY_KEYS.dailyNotes, fallbackSnapshot.dailyNotes),
    periodPlans: normalizePeriodPlans(
      readLocalJson(LEGACY_KEYS.periodPlans, fallbackSnapshot.periodPlans),
      fallbackSnapshot.periodPlans,
    ),
    goals: normalizeLongTermGoals(
      readLocalJson(LEGACY_KEYS.goals, fallbackSnapshot.goals || []),
    ),
    weekReviews: readLocalJson(LEGACY_KEYS.weekReviews, fallbackSnapshot.weekReviews || {}),
    settings: normalizeSettings({
      ...DEFAULT_SETTINGS,
      ...fallbackSnapshot.settings,
      ...readLocalJson(LEGACY_KEYS.settings, {}),
    }),
  };
}

function readLegacySnapshot(fallbackSnapshot) {
  const hasLegacyData = Object.values(LEGACY_KEYS).some(
    (key) => window.localStorage.getItem(key) !== null,
  );
  if (!hasLegacyData) return null;

  return {
    categories: normalizeCategories(readLocalJson(LEGACY_KEYS.categories, [])),
    recurrenceRules: readLocalJson(LEGACY_KEYS.recurrenceRules, []),
    inboxTasks: readLocalJson(LEGACY_KEYS.inboxTasks, []),
    deletedRecords: readLocalJson(LEGACY_KEYS.deletedRecords, []),
    dailyTasks: readLocalJson(LEGACY_KEYS.dailyTasks, {}),
    dailyNotes: readLocalJson(LEGACY_KEYS.dailyNotes, {}),
    periodPlans: normalizePeriodPlans(
      readLocalJson(LEGACY_KEYS.periodPlans, {}),
      fallbackSnapshot.periodPlans,
    ),
    goals: normalizeLongTermGoals(readLocalJson(LEGACY_KEYS.goals, [])),
    weekReviews: readLocalJson(LEGACY_KEYS.weekReviews, {}),
    settings: {
      ...DEFAULT_SETTINGS,
      ...readLocalJson(LEGACY_KEYS.settings, {}),
    },
  };
}

export async function initializePlannerData(fallbackSnapshot) {
  if (!isTauriRuntime()) return loadInitialPlannerData(fallbackSnapshot);

  const status = await invoke("get_database_status");
  if (status.isEmpty) {
    const legacySnapshot = readLegacySnapshot(fallbackSnapshot);
    if (legacySnapshot) {
      await invoke("migrate_legacy_data", { snapshot: legacySnapshot });
    }
  }

  const storedSnapshot = await invoke("load_planner_data");
  return normalizePlannerSnapshot(storedSnapshot, fallbackSnapshot);
}

export async function persistPlannerData(snapshot) {
  if (isTauriRuntime()) {
    await invoke("save_planner_data", { snapshot });
    return;
  }

  window.localStorage.setItem(LEGACY_KEYS.dailyTasks, JSON.stringify(snapshot.dailyTasks));
  window.localStorage.setItem(LEGACY_KEYS.categories, JSON.stringify(snapshot.categories || []));
  window.localStorage.setItem(
    LEGACY_KEYS.recurrenceRules,
    JSON.stringify(snapshot.recurrenceRules || []),
  );
  window.localStorage.setItem(LEGACY_KEYS.inboxTasks, JSON.stringify(snapshot.inboxTasks || []));
  window.localStorage.setItem(
    LEGACY_KEYS.deletedRecords,
    JSON.stringify(snapshot.deletedRecords || []),
  );
  window.localStorage.setItem(LEGACY_KEYS.dailyNotes, JSON.stringify(snapshot.dailyNotes));
  window.localStorage.setItem(LEGACY_KEYS.periodPlans, JSON.stringify(snapshot.periodPlans));
  window.localStorage.setItem(LEGACY_KEYS.goals, JSON.stringify(snapshot.goals || []));
  window.localStorage.setItem(LEGACY_KEYS.weekReviews, JSON.stringify(snapshot.weekReviews || {}));
  window.localStorage.setItem(LEGACY_KEYS.settings, JSON.stringify(snapshot.settings));
}
