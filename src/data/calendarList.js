import { sortTasksByTime } from "./taskTime.js";

export const CALENDAR_LIST_FILTERS = ["pending", "all"];

export function getCalendarListGroups({
  filter = "pending",
  monthDate = new Date(),
  tasksByDate = {},
}) {
  const normalizedFilter = CALENDAR_LIST_FILTERS.includes(filter)
    ? filter
    : "pending";
  const monthPrefix = `${monthDate.getFullYear()}-${String(
    monthDate.getMonth() + 1,
  ).padStart(2, "0")}-`;

  return Object.entries(tasksByDate)
    .filter(([dateKey]) => dateKey.startsWith(monthPrefix))
    .map(([dateKey, tasks]) => {
      const sourceTasks = Array.isArray(tasks) ? tasks : [];
      const visibleTasks = normalizedFilter === "all"
        ? sourceTasks
        : sourceTasks.filter((task) => !task.completed);
      return [dateKey, sortTasksByTime(visibleTasks)];
    })
    .filter(([, tasks]) => tasks.length > 0)
    .sort(([firstKey], [secondKey]) => firstKey.localeCompare(secondKey));
}
