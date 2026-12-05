import { prioritySortRank } from "./priority.js";

const TASK_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export const TASK_TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, "0");
  const minute = index % 2 === 0 ? "00" : "30";
  return `${hour}:${minute}`;
});

export function normalizeTaskTime(value) {
  if (typeof value !== "string") return "";
  const time = value.trim();
  return TASK_TIME_PATTERN.test(time) ? time : "";
}

export function getSuggestedTaskTime(now = new Date()) {
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const optionIndex = Math.min(
    TASK_TIME_OPTIONS.length - 1,
    Math.ceil(currentMinutes / 30),
  );
  return TASK_TIME_OPTIONS[optionIndex];
}

export function getNearbyTaskTimeOptions(value, size = 5, now = new Date()) {
  const normalizedTime = normalizeTaskTime(value);
  const sourceTime = normalizedTime || getSuggestedTaskTime(now);
  const [hour, minute] = sourceTime.split(":").map(Number);
  const centerIndex = Math.min(
    TASK_TIME_OPTIONS.length - 1,
    Math.max(0, Math.round((hour * 60 + minute) / 30)),
  );
  const optionCount = Math.min(
    TASK_TIME_OPTIONS.length,
    Math.max(1, Math.floor(size)),
  );
  const startIndex = Math.min(
    TASK_TIME_OPTIONS.length - optionCount,
    Math.max(0, centerIndex - Math.floor(optionCount / 2)),
  );
  return TASK_TIME_OPTIONS.slice(startIndex, startIndex + optionCount);
}

export function sortTasksByTime(tasks = []) {
  return tasks
    .map((task, index) => ({
      index,
      task,
      time: normalizeTaskTime(task?.time),
      priority: prioritySortRank(task?.priority),
    }))
    .sort((first, second) => {
      if (first.time && second.time) {
        return first.time.localeCompare(second.time)
          || first.priority - second.priority
          || first.index - second.index;
      }
      if (first.time) return -1;
      if (second.time) return 1;
      return first.priority - second.priority || first.index - second.index;
    })
    .map(({ task }) => task);
}
