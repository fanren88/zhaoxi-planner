import { useState } from "react";
import { IconCalendarEvent } from "@tabler/icons-react";
import { recurrenceLabel, offsetDateKey } from "../data/recurrence.js";
import { formatOverdueDateLabel } from "../data/dates.js";
import { TaskCheck } from "../tasks/TaskCheck.jsx";

export function OrganizerView({
  categories,
  onBatchReschedule,
  onCategoryChangeTask,
  onCreateCategory,
  onDeleteSelectedItems,
  onDeleteTask,
  onEditTask,
  onKeepOverdue,
  onPriorityChangeTask,
  onRecurrenceChange,
  onRescheduleTask,
  onTimeChangeTask,
  onToggleTask,
  overdueGroups,
  recurrenceRules,
  todayKey,
  todayTasks = [],
}) {
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const recurrenceRuleMap = new Map(recurrenceRules.map((rule) => [rule.id, rule]));
  const overdueTotal = overdueGroups.reduce((total, [, tasks]) => total + tasks.length, 0);
  const todayTotal = todayTasks.length;

  const todayItems = todayTasks.map((task) => ({
    dateKey: todayKey,
    taskId: task.id,
    title: task.title,
  }));
  const overdueItems = overdueGroups.flatMap(([dateKey, tasks]) => (
    tasks.map((task) => ({ dateKey, taskId: task.id, title: task.title }))
  ));
  const idForItem = (item) => `day:${item.dateKey}:${item.taskId}`;
  const selectableCount = todayItems.length + overdueItems.length;
  const selectedCount = selectedIds.size;
  const allSelected = selectableCount > 0 && selectedCount === selectableCount;

  function toggleItem(item) {
    const id = idForItem(item);
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((current) => (
      current.size === selectableCount
        ? new Set()
        : new Set([...todayItems, ...overdueItems].map(idForItem))
    ));
  }

  function exitBatchMode() {
    setBatchMode(false);
    setSelectedIds(new Set());
  }

  function selectedDayItems() {
    return [...todayItems, ...overdueItems]
      .filter((item) => selectedIds.has(idForItem(item)))
      .map(({ dateKey, taskId }) => ({ dateKey, taskId }));
  }

  function batchMove(targetDateKey) {
    if (!targetDateKey || !selectedIds.size) return;
    onBatchReschedule({
      // 已经在目标日期的任务跳过，避免无意义的重排
      day: selectedDayItems().filter(({ dateKey }) => dateKey !== targetDateKey),
    }, targetDateKey);
    setSelectedIds(new Set());
  }

  function batchDelete() {
    if (!selectedIds.size) return;
    onDeleteSelectedItems({ day: selectedDayItems() });
    setSelectedIds(new Set());
  }

  function renderPickWrapper(item, key, content) {
    if (!batchMode) return <div key={key}>{content}</div>;
    const id = idForItem(item);
    return (
      <div className={`organizer-pick ${selectedIds.has(id) ? "is-selected" : ""}`} key={key}>
        <input
          aria-label={`选择任务：${item.title}`}
          checked={selectedIds.has(id)}
          onChange={() => toggleItem(item)}
          type="checkbox"
        />
        {content}
      </div>
    );
  }

  return (
    <div className="organizer-view" aria-label="待整理任务">
      <>
          {batchMode || selectableCount > 0 ? (
            <div className={`organizer-batch-bar ${batchMode ? "is-batch" : ""}`}>
              {batchMode ? (
                <>
                  <label className="organizer-batch-select-all">
                    <input
                      aria-label="全选待整理任务"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      type="checkbox"
                    />
                    全选
                  </label>
                  <span className="organizer-batch-count">已选 {selectedCount} 项</span>
                  <div className="organizer-batch-actions">
                    <button disabled={!selectedCount} onClick={() => batchMove(todayKey)} type="button">
                      安排到今天
                    </button>
                    <button
                      disabled={!selectedCount}
                      onClick={() => batchMove(offsetDateKey(todayKey, 1))}
                      type="button"
                    >
                      安排到明天
                    </button>
                    <button
                      className="organizer-batch-delete"
                      disabled={!selectedCount}
                      onClick={batchDelete}
                      type="button"
                    >
                      删除所选
                    </button>
                    <label className={`organizer-batch-date ${selectedCount ? "" : "is-disabled"}`}>
                      <span className="sr-only">安排到指定日期</span>
                      <input
                        aria-label="安排到指定日期"
                        disabled={!selectedCount}
                        onChange={(event) => {
                          if (event.target.value) batchMove(event.target.value);
                        }}
                        type="date"
                      />
                      <IconCalendarEvent size={16} stroke={1.55} aria-hidden="true" />
                    </label>
                    <button onClick={exitBatchMode} type="button">完成</button>
                  </div>
                </>
              ) : (
                <button
                  className="organizer-batch-toggle"
                  onClick={() => setBatchMode(true)}
                  type="button"
                >
                  批量整理
                </button>
              )}
            </div>
          ) : (
            <p className="organizer-empty">没有待整理的任务。</p>
          )}
          {todayTasks.length ? (
            <section className="organizer-section" aria-label="今天的任务">
              <header className="organizer-section-heading">
                <strong>今天</strong>
                <small>{todayTotal} 项</small>
              </header>
              {todayTasks.map((task) => renderPickWrapper(
                { dateKey: todayKey, taskId: task.id, title: task.title },
                task.id,
                <TaskCheck
                  categories={categories}
                  categoryId={task.categoryId}
                  completed={false}
                  expandable
                  id={task.id}
                  label={task.title}
                  onCategoryChange={(categoryId) => onCategoryChangeTask(todayKey, task.id, categoryId)}
                  onCreateCategory={onCreateCategory}
                  onDelete={() => onDeleteTask(todayKey, task.id)}
                  onEdit={(title) => onEditTask(todayKey, task.id, title)}
                  onPriorityChange={(priority) => onPriorityChangeTask(todayKey, task.id, priority)}
                  onRecurrenceChange={(updates) => onRecurrenceChange(todayKey, task.id, updates)}
                  onReschedule={(targetDateKey) => onRescheduleTask(todayKey, task.id, targetDateKey)}
                  onTimeChange={(time) => onTimeChangeTask(todayKey, task.id, time)}
                  onToggle={() => onToggleTask(todayKey, task.id)}
                  priority={task.priority}
                  recurrence={task.recurrenceId
                    ? recurrenceLabel(recurrenceRuleMap.get(task.recurrenceId))
                    : undefined}
                  recurrenceRule={task.recurrenceId
                    ? { ...recurrenceRuleMap.get(task.recurrenceId), occurrenceDate: task.occurrenceDate || todayKey }
                    : undefined}
                  time={task.time}
                  todayKey={todayKey}
                />,
              ))}
            </section>
          ) : null}
          {overdueGroups.length ? (
            <section className="organizer-section" aria-label="过期未完成">
              <header className="organizer-section-heading">
                <strong>过期未完成</strong>
                <small>{overdueTotal} 项</small>
              </header>
              {overdueGroups.map(([dateKey, tasks]) => (
                <div className="organizer-date-group" key={dateKey}>
                  <span className="organizer-date">{formatOverdueDateLabel(dateKey, todayKey)}</span>
                  {tasks.map((task) => renderPickWrapper(
                    { dateKey, taskId: task.id, title: task.title },
                    task.id,
                    <TaskCheck
                      categories={categories}
                      categoryId={task.categoryId}
                      completed={false}
                      expandable
                      id={task.id}
                      label={task.title}
                      onCategoryChange={(categoryId) => onCategoryChangeTask(dateKey, task.id, categoryId)}
                      onCreateCategory={onCreateCategory}
                      onDelete={() => onDeleteTask(dateKey, task.id)}
                      onEdit={(title) => onEditTask(dateKey, task.id, title)}
                      onKeep={() => onKeepOverdue(dateKey, task.id)}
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
                    />,
                  ))}
                </div>
              ))}
            </section>
          ) : null}
      </>
    </div>
  );
}
