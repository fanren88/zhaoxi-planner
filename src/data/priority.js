export const PRIORITY_VALUES = ["high", "medium", "low"];

export const PRIORITY_LABELS = {
  high: "高优先级",
  medium: "中优先级",
  low: "低优先级",
};

export function normalizePriority(value) {
  return PRIORITY_VALUES.includes(value) ? value : undefined;
}

export function prioritySortRank(priority) {
  const index = PRIORITY_VALUES.indexOf(priority);
  return index === -1 ? PRIORITY_VALUES.length : index;
}

export function setDailyTaskPriority(tasksByDate, dateKey, taskId, priority) {
  const normalizedPriority = normalizePriority(priority);
  return {
    ...tasksByDate,
    [dateKey]: (tasksByDate[dateKey] || []).map((task) => {
      if (task.id !== taskId) return task;
      const nextTask = { ...task };
      if (normalizedPriority) nextTask.priority = normalizedPriority;
      else delete nextTask.priority;
      return nextTask;
    }),
  };
}

export function setInboxTaskPriority(inboxTasks, taskId, priority) {
  const normalizedPriority = normalizePriority(priority);
  return (inboxTasks || []).map((task) => {
    if (task.id !== taskId) return task;
    const nextTask = { ...task };
    if (normalizedPriority) nextTask.priority = normalizedPriority;
    else delete nextTask.priority;
    return nextTask;
  });
}
