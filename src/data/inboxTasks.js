export function createInboxTask({
  categoryId,
  id,
  title,
}, now = new Date().toISOString()) {
  const trimmedTitle = String(title || "").trim();
  if (!id || !trimmedTitle) throw new Error("待安排任务不能为空");
  return {
    id,
    title: trimmedTitle,
    createdAt: now,
    updatedAt: now,
    ...(categoryId ? { categoryId } : {}),
  };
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

