import { recurrenceLabel } from "../data/recurrence.js";
import { formatOverdueDateLabel } from "../data/dates.js";
import { InboxTaskRow } from "../tasks/InboxTaskRow.jsx";
import { TaskCheck } from "../tasks/TaskCheck.jsx";

export function OrganizerView({
  categories,
  inboxTasks,
  onCategoryChangeTask,
  onCreateCategory,
  onDeleteInboxTask,
  onDeleteTask,
  onEditInboxTask,
  onEditTask,
  onKeepOverdue,
  onRecurrenceChange,
  onRescheduleTask,
  onScheduleInboxTask,
  onToggleTask,
  overdueGroups,
  recurrenceRules,
  todayKey,
}) {
  const recurrenceRuleMap = new Map(recurrenceRules.map((rule) => [rule.id, rule]));
  const overdueTotal = overdueGroups.reduce((total, [, tasks]) => total + tasks.length, 0);
  const hasContent = overdueTotal > 0 || inboxTasks.length > 0;

  return (
    <div className="organizer-view" aria-label="待整理任务">
      {!hasContent ? (
        <div className="calendar-list-empty">没有待整理的任务。</div>
      ) : (
        <>
          {overdueGroups.length ? (
            <section className="organizer-section" aria-label="过期未完成">
              <header className="organizer-section-heading">
                <strong>过期未完成</strong>
                <small>{overdueTotal} 项</small>
              </header>
              {overdueGroups.map(([dateKey, tasks]) => (
                <div className="organizer-date-group" key={dateKey}>
                  <span className="organizer-date">{formatOverdueDateLabel(dateKey, todayKey)}</span>
                  {tasks.map((task) => (
                    <TaskCheck
                      categories={categories}
                      categoryId={task.categoryId}
                      completed={false}
                      expandable
                      id={task.id}
                      key={task.id}
                      label={task.title}
                      onCategoryChange={(categoryId) => onCategoryChangeTask(dateKey, task.id, categoryId)}
                      onCreateCategory={onCreateCategory}
                      onDelete={() => onDeleteTask(dateKey, task.id)}
                      onEdit={(title) => onEditTask(dateKey, task.id, title)}
                      onKeep={() => onKeepOverdue(dateKey, task.id)}
                      onRecurrenceChange={(updates) => onRecurrenceChange(dateKey, task.id, updates)}
                      onReschedule={(targetDateKey) => onRescheduleTask(dateKey, task.id, targetDateKey)}
                      onTimeChange={(time) => onTimeChangeTask(dateKey, task.id, time)}
                      onToggle={() => onToggleTask(dateKey, task.id)}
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
              ))}
            </section>
          ) : null}
          {inboxTasks.length ? (
            <section className="organizer-section" aria-label="待安排">
              <header className="organizer-section-heading">
                <strong>待安排</strong>
                <small>{inboxTasks.length} 项</small>
              </header>
              <div className="organizer-inbox-list">
                {inboxTasks.map((task) => (
                  <InboxTaskRow
                    categories={categories}
                    key={task.id}
                    onDelete={() => onDeleteInboxTask(task.id)}
                    onEdit={(title) => onEditInboxTask(task.id, title)}
                    onSchedule={(targetDateKey) => onScheduleInboxTask(task.id, targetDateKey)}
                    task={task}
                    todayKey={todayKey}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
