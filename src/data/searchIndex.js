import { formatDayLabel } from "./dates.js";

export const SEARCH_RESULT_LIMIT = 50;

const PERIOD_KINDS = ["week", "month", "year"];

export function buildPlannerSearchIndex({ tasksByDate = {}, plans = {}, goals = [] }) {
  const entries = [];
  for (const [dateKey, tasks] of Object.entries(tasksByDate)) {
    for (const task of tasks || []) {
      entries.push({
        taskId: task.id,
        title: task.title,
        titleLower: String(task.title || "").toLowerCase(),
        completed: task.completed,
        source: { kind: "day", dateKey, label: formatDayLabel(dateKey) },
      });
    }
  }
  for (const period of PERIOD_KINDS) {
    for (const plan of Object.values(plans[period] || {})) {
      for (const task of plan.tasks || []) {
        entries.push({
          taskId: task.id,
          title: task.title,
          titleLower: String(task.title || "").toLowerCase(),
          completed: task.completed,
          source: {
            kind: "period",
            period,
            periodKey: plan.periodKey,
            label: plan.title || plan.periodKey,
          },
        });
      }
    }
  }
  for (const goal of goals) {
    entries.push({
      goalId: goal.id,
      resultId: `goal:${goal.id}`,
      title: goal.title,
      titleLower: String(goal.title || "").toLowerCase(),
      completed: goal.status === "achieved",
      source: { kind: "goal", label: "长期目标" },
    });
  }
  return { entries };
}

export function searchPlanner(index, query, limit = SEARCH_RESULT_LIMIT) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const out = [];
  for (const entry of index.entries) {
    if (!entry.titleLower.includes(q)) continue;
    const result = { title: entry.title, completed: entry.completed, source: entry.source };
    if (entry.taskId) result.taskId = entry.taskId;
    if (entry.goalId) {
      result.goalId = entry.goalId;
      result.resultId = entry.resultId;
    }
    out.push(result);
  }
  out.sort((first, second) => Number(first.completed) - Number(second.completed));
  return out.slice(0, limit);
}
