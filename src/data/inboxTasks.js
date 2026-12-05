import { normalizePriority } from "./priority.js";

const TARGET_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeInboxTargetDate(value) {
  return typeof value === "string" && TARGET_DATE_PATTERN.test(value) ? value : undefined;
}

export function createInboxTask({
  categoryId,
  id,
  note,
  priority,
  targetDate,
  title,
}, now = new Date().toISOString()) {
  const trimmedTitle = String(title || "").trim();
  if (!id || !trimmedTitle) throw new Error("待办不能为空");
  const normalizedPriority = normalizePriority(priority);
  const trimmedNote = typeof note === "string" ? note.trim() : "";
  const normalizedTargetDate = normalizeInboxTargetDate(targetDate);
  return {
    id,
    title: trimmedTitle,
    createdAt: now,
    updatedAt: now,
    ...(categoryId ? { categoryId } : {}),
    ...(normalizedPriority ? { priority: normalizedPriority } : {}),
    ...(trimmedNote ? { note: trimmedNote } : {}),
    ...(normalizedTargetDate ? { targetDate: normalizedTargetDate } : {}),
  };
}

export function setInboxTaskField(inboxTasks, taskId, field, value) {
  return (inboxTasks || []).map((task) => {
    if (task.id !== taskId) return task;
    const nextTask = { ...task };
    if (value) nextTask[field] = value;
    else delete nextTask[field];
    return nextTask;
  });
}

export function setInboxTaskNote(inboxTasks, taskId, note) {
  const trimmedNote = typeof note === "string" ? note.trim() : "";
  return setInboxTaskField(inboxTasks, taskId, "note", trimmedNote);
}

export function setInboxTaskTargetDate(inboxTasks, taskId, targetDate) {
  return setInboxTaskField(
    inboxTasks,
    taskId,
    "targetDate",
    normalizeInboxTargetDate(targetDate),
  );
}

function targetDateRank(targetDate, todayKey) {
  if (!targetDate) return 3;
  if (targetDate < todayKey) return 0;
  if (targetDate === todayKey) return 1;
  return 2;
}

export function sortInboxTasks(inboxTasks = [], todayKey) {
  return (inboxTasks || [])
    .map((task, index) => ({
      index,
      rank: targetDateRank(task?.targetDate, todayKey),
      targetDate: task?.targetDate || "",
      task,
    }))
    .sort((first, second) => (
      first.rank - second.rank
      || (first.targetDate ? first.targetDate.localeCompare(second.targetDate) : 0)
      || first.index - second.index
    ))
    .map(({ task }) => task);
}

export function countDueInboxTasks(inboxTasks = [], todayKey) {
  return (inboxTasks || []).filter((task) => (
    task?.targetDate && task.targetDate <= todayKey
  )).length;
}

export function scheduleInboxTask(inboxTasks, tasksByDate, taskId, dateKey, now = new Date().toISOString()) {
  const task = (inboxTasks || []).find((item) => item.id === taskId);
  if (!task) return { inboxTasks, tasksByDate };
  return {
    inboxTasks: inboxTasks.filter((item) => item.id !== taskId),
    tasksByDate: {
      ...tasksByDate,
      [dateKey]: [
        ...(tasksByDate[dateKey] || []),
        {
          id: task.id,
          title: task.title,
          completed: false,
          createdAt: task.createdAt,
          updatedAt: now,
          ...(task.categoryId ? { categoryId: task.categoryId } : {}),
          ...(task.priority ? { priority: task.priority } : {}),
        },
      ],
    },
  };
}

export function scheduleAllInboxTasks(inboxTasks, tasksByDate, dateKey, now = new Date().toISOString()) {
  return (inboxTasks || []).reduce(
    (state, task) => scheduleInboxTask(state.inboxTasks, state.tasksByDate, task.id, dateKey, now),
    { inboxTasks: [...(inboxTasks || [])], tasksByDate },
  );
}
