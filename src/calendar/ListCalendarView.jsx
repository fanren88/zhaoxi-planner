import { useMemo } from "react";
import { formatDay, toKey } from "../data/dates.js";
import { getCalendarListGroups } from "../data/calendarList.js";
import { recurrenceLabel } from "../data/recurrence.js";
import { TaskCheck } from "../tasks/TaskCheck.jsx";

export function ListCalendarView({
  categories,
  filter,
  monthDate,
  onCategoryChangeTask,
  onCreateCategory,
  onDeleteTask,
  onEditTask,
  onFilterChange,
  onMoveTask,
  onPriorityChangeTask,
  onRecurrenceChange,
  onRescheduleTask,
  onSelectDate,
  onTimeChangeTask,
  onToggleTask,
  selectedDate,
  recurrenceRules,
  tasksByDate,
  todayKey,
}) {
  const groups = useMemo(() => getCalendarListGroups({
    filter,
    monthDate,
    tasksByDate,
  }), [filter, monthDate, tasksByDate]);
  const selectedKey = toKey(selectedDate);
  const recurrenceRuleMap = new Map(recurrenceRules.map((rule) => [rule.id, rule]));
  const scopeLabel = `${monthDate.getFullYear()}年${monthDate.getMonth() + 1}月`;

  return (
    <div className="calendar-list-view" aria-label={`${monthDate.getFullYear()}年${monthDate.getMonth() + 1}月任务列表`}>
      <div className="calendar-list-toolbar">
        <p className="calendar-list-scope">
          <strong>{scopeLabel}</strong>
          <span>仅显示有任务的日期</span>
        </p>
        <div className="calendar-list-filter" role="group" aria-label="列表任务范围">
          <button
            aria-pressed={filter === "pending"}
            className={filter === "pending" ? "is-active" : ""}
            onClick={() => onFilterChange("pending")}
            type="button"
          >
            未完成
          </button>
          <button
            aria-pressed={filter === "all"}
            className={filter === "all" ? "is-active" : ""}
            onClick={() => onFilterChange("all")}
            type="button"
          >
            全部
          </button>
        </div>
      </div>

      {groups.length ? groups.map(([dateKey, tasks]) => {
        const [year, month, day] = dateKey.split("-").map(Number);
        const date = new Date(year, month - 1, day);
        const label = formatDay(date);
        return (
          <section className={`list-day-group ${dateKey === selectedKey ? "is-selected" : ""}`} key={dateKey}>
            <button className="list-day-heading" onClick={() => onSelectDate(date)} type="button">
              <strong>{label.date}</strong>
              <span>{label.weekday}</span>
              <small>{tasks.length} 项</small>
            </button>
            <div className="list-day-tasks">
              {tasks.map((task) => (
                <TaskCheck
                  categories={categories}
                  categoryId={task.categoryId}
                  completed={task.completed}
                  id={task.id}
                  key={task.id}
                  label={task.title}
                  onCategoryChange={(categoryId) => onCategoryChangeTask(dateKey, task.id, categoryId)}
                  onCreateCategory={onCreateCategory}
                  onDelete={() => onDeleteTask(dateKey, task.id)}
                  onEdit={(title) => onEditTask(dateKey, task.id, title)}
                  onMove={(sourceId, targetId) => onMoveTask(dateKey, sourceId, targetId)}
                  onPriorityChange={(priority) => onPriorityChangeTask(dateKey, task.id, priority)}
                  onRecurrenceChange={(updates) => onRecurrenceChange(dateKey, task.id, updates)}
                  onReschedule={(targetDateKey) => onRescheduleTask(dateKey, task.id, targetDateKey)}
                  onTimeChange={(time) => onTimeChangeTask(dateKey, task.id, time)}
                  onToggle={() => onToggleTask(dateKey, task.id)}
                  priority={task.priority}
                  recurrence={task.recurrenceId
                    ? recurrenceLabel(recurrenceRuleMap.get(task.recurrenceId))
                    : undefined}
                  recurrenceRule={task.recurrenceId
                    ? { ...recurrenceRuleMap.get(task.recurrenceId), occurrenceDate: task.occurrenceDate || dateKey }
                    : undefined}
                  time={task.time}
                  todayKey={todayKey}
                />
              ))}
            </div>
          </section>
        );
      }) : (
        <div className="calendar-list-empty">
          {filter === "pending" ? "这个月没有未完成任务。" : "这个月还没有任务。"}
        </div>
      )}
    </div>
  );
}
