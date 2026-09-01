import { startOfWeek } from "./periods.js";

export const CATEGORY_NAME_MAX_LENGTH = 20;
export const CATEGORY_STAT_SCOPES = ["week", "month", "year", "all"];

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function normalizeCategoryName(name) {
  return typeof name === "string" ? name.trim() : "";
}

export function getCategoryNameError(name, categories = [], excludedId = null) {
  const normalizedName = normalizeCategoryName(name);
  if (!normalizedName) return "请输入类别名称";
  if (normalizedName.length > CATEGORY_NAME_MAX_LENGTH) {
    return `类别名称不能超过 ${CATEGORY_NAME_MAX_LENGTH} 个字符`;
  }
  const duplicate = categories.some((category) => (
    category.id !== excludedId
    && normalizeCategoryName(category.name).localeCompare(
      normalizedName,
      undefined,
      { sensitivity: "accent" },
    ) === 0
  ));
  return duplicate ? "已经有同名类别" : "";
}

export function normalizeCategories(categories = []) {
  if (!Array.isArray(categories)) return [];
  const names = new Set();
  const ids = new Set();
  return categories.flatMap((category) => {
    if (!category || typeof category !== "object") return [];
    const id = typeof category.id === "string" ? category.id.trim() : "";
    const name = normalizeCategoryName(category.name);
    const comparableName = name.toLocaleLowerCase();
    if (
      !id
      || !name
      || name.length > CATEGORY_NAME_MAX_LENGTH
      || ids.has(id)
      || names.has(comparableName)
    ) {
      return [];
    }
    ids.add(id);
    names.add(comparableName);
    return [{
      id,
      name,
      createdAt: typeof category.createdAt === "string" ? category.createdAt : "",
    }];
  });
}

export function createCategoryRecord(
  categories,
  name,
  id,
  createdAt = new Date().toISOString(),
) {
  const error = getCategoryNameError(name, categories);
  if (error) throw new Error(error);
  if (typeof id !== "string" || !id.trim()) throw new Error("类别 ID 无效");
  return {
    id: id.trim(),
    name: normalizeCategoryName(name),
    createdAt,
  };
}

export function renameCategoryRecord(categories, categoryId, name) {
  const error = getCategoryNameError(name, categories, categoryId);
  if (error) throw new Error(error);
  const normalizedName = normalizeCategoryName(name);
  let found = false;
  const nextCategories = categories.map((category) => {
    if (category.id !== categoryId) return category;
    found = true;
    return { ...category, name: normalizedName };
  });
  if (!found) throw new Error("没有找到这个类别");
  return nextCategories;
}

export function getCategoryReferenceCount(
  tasksByDate,
  categoryId,
  recurrenceRules = [],
  inboxTasks = [],
) {
  const dailyCount = Object.values(tasksByDate || {}).reduce((count, tasks) => (
    count + (
      Array.isArray(tasks)
        ? tasks.filter((task) => task.categoryId === categoryId).length
        : 0
    )
  ), 0);
  return dailyCount
    + recurrenceRules.filter((rule) => rule.categoryId === categoryId).length
    + inboxTasks.filter((task) => task.categoryId === categoryId).length;
}

export function isCategoryReferenced(tasksByDate, categoryId, recurrenceRules, inboxTasks) {
  return getCategoryReferenceCount(
    tasksByDate,
    categoryId,
    recurrenceRules,
    inboxTasks,
  ) > 0;
}

export function deleteCategoryRecord(
  categories,
  tasksByDate,
  categoryId,
  recurrenceRules = [],
  inboxTasks = [],
) {
  if (isCategoryReferenced(tasksByDate, categoryId, recurrenceRules, inboxTasks)) {
    throw new Error("先从相关任务中移除类别后再删除");
  }
  return categories.filter((category) => category.id !== categoryId);
}

export function setDailyTaskCategory(
  tasksByDate,
  date,
  taskId,
  categoryId,
  categories,
) {
  const normalizedCategoryId = categoryId || "";
  if (
    normalizedCategoryId
    && !categories.some((category) => category.id === normalizedCategoryId)
  ) {
    throw new Error("没有找到这个类别");
  }
  return {
    ...tasksByDate,
    [date]: (tasksByDate[date] || []).map((task) => {
      if (task.id !== taskId) return task;
      const nextTask = { ...task };
      if (normalizedCategoryId) nextTask.categoryId = normalizedCategoryId;
      else delete nextTask.categoryId;
      return nextTask;
    }),
  };
}

function isDateInScope(taskDateKey, scope, anchor) {
  if (scope === "all") return true;
  const anchorDate = new Date(
    anchor.getFullYear(),
    anchor.getMonth(),
    anchor.getDate(),
    12,
  );
  if (scope === "year") return taskDateKey.startsWith(`${anchorDate.getFullYear()}-`);
  if (scope === "month") {
    const monthPrefix = `${anchorDate.getFullYear()}-${String(anchorDate.getMonth() + 1).padStart(2, "0")}-`;
    return taskDateKey.startsWith(monthPrefix);
  }
  const start = startOfWeek(anchorDate);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return taskDateKey >= dateKey(start) && taskDateKey <= dateKey(end);
}

export function getCategoryCompletionStats({
  anchor = new Date(),
  categories = [],
  scope = "week",
  tasksByDate = {},
}) {
  const normalizedScope = CATEGORY_STAT_SCOPES.includes(scope) ? scope : "week";
  const counts = new Map();

  for (const [taskDateKey, tasks] of Object.entries(tasksByDate)) {
    if (!isDateInScope(taskDateKey, normalizedScope, anchor)) continue;
    for (const task of tasks || []) {
      if (!task.completed || !task.categoryId) continue;
      counts.set(task.categoryId, (counts.get(task.categoryId) || 0) + 1);
    }
  }

  return categories
    .map((category, index) => ({
      categoryId: category.id,
      name: category.name,
      count: counts.get(category.id) || 0,
      categoryOrder: index,
    }))
    .filter((item) => item.count > 0)
    .sort((left, right) => (
      right.count - left.count || left.categoryOrder - right.categoryOrder
    ))
    .map(({ categoryOrder: _categoryOrder, ...item }) => item);
}
