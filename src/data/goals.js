export const GOAL_STATUSES = ["active", "achieved"];

export function normalizeLongTermGoals(goals = []) {
  if (!Array.isArray(goals)) return [];

  return goals
    .filter((goal) => (
      goal
      && typeof goal === "object"
      && typeof goal.id === "string"
      && goal.id.trim()
      && typeof goal.title === "string"
      && goal.title.trim()
    ))
    .map((goal) => {
      const status = GOAL_STATUSES.includes(goal.status) ? goal.status : "active";
      const createdAt = typeof goal.createdAt === "string" ? goal.createdAt : "";
      const updatedAt = typeof goal.updatedAt === "string" ? goal.updatedAt : createdAt;
      return {
        id: goal.id,
        title: goal.title.trim(),
        note: typeof goal.note === "string" ? goal.note : "",
        status,
        createdAt,
        updatedAt,
        ...(typeof goal.achievedAt === "string" && goal.achievedAt
          ? { achievedAt: goal.achievedAt }
          : {}),
        ...(typeof goal.archivedAt === "string" && goal.archivedAt
          ? { archivedAt: goal.archivedAt }
          : {}),
      };
    });
}

export function createLongTermGoal(title, id, now) {
  const trimmedTitle = title.trim();
  if (!trimmedTitle) return null;
  return {
    id,
    title: trimmedTitle,
    status: "active",
    createdAt: now,
    updatedAt: now,
  };
}

export function updateLongTermGoal(goals, goalId, updates, now) {
  return goals.map((goal) => (
    goal.id === goalId
      ? { ...goal, ...updates, updatedAt: now }
      : goal
  ));
}

export function changeLongTermGoalStatus(goals, goalId, status, now) {
  if (!GOAL_STATUSES.includes(status)) return goals;
  return goals.map((goal) => {
    if (goal.id !== goalId) return goal;
    const nextGoal = { ...goal, status, updatedAt: now };
    if (status === "achieved") {
      nextGoal.achievedAt = now;
      delete nextGoal.archivedAt;
    } else {
      delete nextGoal.achievedAt;
      delete nextGoal.archivedAt;
    }
    return nextGoal;
  });
}

export function reorderLongTermGoals(goals, sourceId, targetId) {
  if (sourceId === targetId) return goals;
  const sourceIndex = goals.findIndex((goal) => goal.id === sourceId);
  const targetIndex = goals.findIndex((goal) => goal.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0) return goals;
  const reordered = [...goals];
  const [movedGoal] = reordered.splice(sourceIndex, 1);
  reordered.splice(targetIndex, 0, movedGoal);
  return reordered;
}
