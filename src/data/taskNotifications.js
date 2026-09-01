function taskDateTime(dateKey, time) {
  const date = new Date(`${dateKey}T${time}:00`);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function notificationIdForTask(taskId) {
  let hash = 2166136261;
  for (const character of taskId) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash | 0) || 1;
}

export function getDesiredTaskNotifications(
  tasksByDate,
  now = new Date(),
  limit = 64,
) {
  return Object.entries(tasksByDate || {})
    .flatMap(([dateKey, tasks]) => (tasks || []).flatMap((task) => {
      if (task.completed || !task.time) return [];
      const at = taskDateTime(dateKey, task.time);
      if (!at || at.getTime() <= now.getTime()) return [];
      return [{
        id: notificationIdForTask(task.id),
        taskId: task.id,
        dateKey,
        title: task.title,
        at,
      }];
    }))
    .sort((left, right) => left.at - right.at)
    .slice(0, limit);
}

