import { invoke } from "@tauri-apps/api/core";
import { normalizeCategories } from "./categories.js";
import { normalizeLongTermGoals } from "./goals.js";

const LEGACY_KEYS = {
  dailyTasks: "zhaoxi.daily-tasks.v1",
  dailyNotes: "zhaoxi.daily-notes.v1",
  periodPlans: "zhaoxi.period-plans.v1",
  goals: "zhaoxi.goals.v1",
  categories: "zhaoxi.categories.v1",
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
  const dailyTasks = Object.fromEntries(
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
  return {
    categories,
    dailyTasks,
    dailyNotes: snapshot?.dailyNotes || {},
    periodPlans: normalizePeriodPlans(snapshot?.periodPlans),
    goals: normalizeLongTermGoals(snapshot?.goals),
    weekReviews: snapshot?.weekReviews || {},
    settings: normalizeSettings({
      ...DEFAULT_SETTINGS,
      ...fallbackSnapshot?.settings,
      ...snapshot?.settings,
    }),
  };
}

export function loadInitialPlannerData(fallbackSnapshot) {
  if (typeof window === "undefined") return fallbackSnapshot;
  return {
    categories: normalizeCategories(
      readLocalJson(LEGACY_KEYS.categories, fallbackSnapshot.categories || []),
    ),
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
  window.localStorage.setItem(LEGACY_KEYS.dailyNotes, JSON.stringify(snapshot.dailyNotes));
  window.localStorage.setItem(LEGACY_KEYS.periodPlans, JSON.stringify(snapshot.periodPlans));
  window.localStorage.setItem(LEGACY_KEYS.goals, JSON.stringify(snapshot.goals || []));
  window.localStorage.setItem(LEGACY_KEYS.weekReviews, JSON.stringify(snapshot.weekReviews || {}));
  window.localStorage.setItem(LEGACY_KEYS.settings, JSON.stringify(snapshot.settings));
}
