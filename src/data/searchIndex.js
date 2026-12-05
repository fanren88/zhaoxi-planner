import { formatDayLabel } from "./dates.js";

export const SEARCH_RESULT_LIMIT = 50;

const PERIOD_KINDS = ["week", "month", "year"];

function previewFirstLine(text) {
  const firstLine = text.split("\n").map((line) => line.trim()).find(Boolean) || "";
  return firstLine.length > 80 ? `${firstLine.slice(0, 80)}…` : firstLine;
}

export function buildPlannerSearchIndex({ tasksByDate = {}, plans = {}, goals = [], inboxTasks = [] }) {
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
  for (const task of inboxTasks || []) {
    if (!task?.id || !String(task.title || "").trim()) continue;
    const note = String(task.note || "");
    entries.push({
      taskId: task.id,
      resultId: `inbox:${task.id}`,
      title: task.title,
      titleLower: String(task.title || "").toLowerCase(),
      ...(note.trim() ? { noteLower: note.toLowerCase() } : {}),
      completed: false,
      source: { kind: "inbox", label: "待办" },
    });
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
      const note = String(plan.note || "");
      if (note.trim()) {
        entries.push({
          title: previewFirstLine(note),
          titleLower: note.toLowerCase(),
          completed: false,
          source: {
            kind: "period",
            period,
            periodKey: plan.periodKey,
            label: `${plan.title || plan.periodKey} 的备注`,
          },
        });
      }
    }
  }
  for (const goal of goals) {
    const goalNote = String(goal.note || "");
    entries.push({
      goalId: goal.id,
      resultId: `goal:${goal.id}`,
      title: goal.title,
      titleLower: String(goal.title || "").toLowerCase(),
      ...(goalNote.trim() ? { noteLower: goalNote.toLowerCase() } : {}),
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
    if (!entry.titleLower.includes(q) && !entry.noteLower?.includes(q)) continue;
    const result = { title: entry.title, completed: entry.completed, source: entry.source };
    if (entry.taskId) result.taskId = entry.taskId;
    if (entry.goalId) {
      result.goalId = entry.goalId;
      result.resultId = entry.resultId;
    }
    if (entry.resultId && !entry.goalId) result.resultId = entry.resultId;
    out.push(result);
  }
  out.sort((first, second) => Number(first.completed) - Number(second.completed));
  return out.slice(0, limit);
}
