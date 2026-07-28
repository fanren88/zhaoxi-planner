function stripOverdueReview(task) {
  const { overdueReviewedAt: _reviewedAt, ...nextTask } = task;
  return nextTask;
}

export function getPendingOverdueGroups(tasksByDate, todayKey) {
  return Object.entries(tasksByDate)
    .filter(([dateKey]) => dateKey < todayKey)
    .map(([dateKey, tasks]) => [
      dateKey,
      tasks.filter((task) => !task.completed && !task.overdueReviewedAt),
    ])
    .filter(([, tasks]) => tasks.length)
    .sort(([firstKey], [secondKey]) => firstKey.localeCompare(secondKey));
}

export function keepOverdueTask(tasksByDate, dateKey, taskId, reviewedAt) {
  return {
    ...tasksByDate,
    [dateKey]: (tasksByDate[dateKey] || []).map((task) => (
      task.id === taskId ? { ...task, overdueReviewedAt: reviewedAt } : task
    )),
  };
}

export function rescheduleDailyTask(tasksByDate, sourceDateKey, taskId, targetDateKey) {
  if (!targetDateKey || sourceDateKey === targetDateKey) return tasksByDate;
  const sourceTasks = tasksByDate[sourceDateKey] || [];
  const task = sourceTasks.find((item) => item.id === taskId);
  if (!task) return tasksByDate;

  return {
    ...tasksByDate,
    [sourceDateKey]: sourceTasks.filter((item) => item.id !== taskId),
    [targetDateKey]: [
      ...(tasksByDate[targetDateKey] || []),
      stripOverdueReview(task),
    ],
  };
}

export function movePendingOverdueTasks(tasksByDate, targetDateKey) {
  const groups = getPendingOverdueGroups(tasksByDate, targetDateKey);
  const movedTasks = groups.flatMap(([sourceDateKey, tasks]) => (
    tasks.map((task) => ({
      sourceDateKey,
      sourceIndex: (tasksByDate[sourceDateKey] || []).findIndex((item) => item.id === task.id),
      task: stripOverdueReview(task),
    }))
  ));
  if (!movedTasks.length) return { movedTasks: [], tasksByDate };

  const movedIds = new Set(movedTasks.map(({ task }) => task.id));
  const next = { ...tasksByDate };
  for (const [dateKey, tasks] of groups) {
    const groupIds = new Set(tasks.map((task) => task.id));
    next[dateKey] = (next[dateKey] || []).filter((task) => !groupIds.has(task.id));
  }
  next[targetDateKey] = [
    ...(next[targetDateKey] || []).filter((task) => !movedIds.has(task.id)),
    ...movedTasks.map(({ task }) => task),
  ];

  return { movedTasks, tasksByDate: next };
}

export function undoPendingOverdueMove(tasksByDate, targetDateKey, movedTasks) {
  if (!movedTasks.length) return tasksByDate;
  const movedIds = new Set(movedTasks.map(({ task }) => task.id));
  const currentTargetTasks = tasksByDate[targetDateKey] || [];
  const currentById = new Map(currentTargetTasks.map((task) => [task.id, task]));
  const next = {
    ...tasksByDate,
    [targetDateKey]: currentTargetTasks.filter((task) => !movedIds.has(task.id)),
  };

  const recordsByDate = new Map();
  for (const record of movedTasks) {
    if (!recordsByDate.has(record.sourceDateKey)) recordsByDate.set(record.sourceDateKey, []);
    recordsByDate.get(record.sourceDateKey).push(record);
  }

  for (const [sourceDateKey, records] of recordsByDate) {
    const restored = [...(next[sourceDateKey] || [])];
    records
      .sort((first, second) => first.sourceIndex - second.sourceIndex)
      .forEach((record) => {
        const task = currentById.get(record.task.id) || record.task;
        const index = Math.min(Math.max(record.sourceIndex, 0), restored.length);
        restored.splice(index, 0, task);
      });
    next[sourceDateKey] = restored;
  }

  return next;
}
