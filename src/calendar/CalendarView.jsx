import { useEffect, useMemo, useRef, useState } from "react";
import {
  IconCalendarEvent,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconCircle,
  IconClock,
  IconPlus,
} from "@tabler/icons-react";
import { WEEKDAYS, MONTHS, buildCalendar, buildWeek, formatDay, formatOverdueDateLabel, formatWeekRange, toKey } from "../data/dates.js";
import { getPendingOverdueGroups } from "../data/overdueTasks.js";
import { recurrenceLabel } from "../data/recurrence.js";
import { normalizeTaskTime, sortTasksByTime } from "../data/taskTime.js";
import { useDismissiblePopover } from "../hooks/usePopovers.js";
import { SaveStatus } from "../components/SaveStatus.jsx";
import { ListCalendarView } from "./ListCalendarView.jsx";
import { OrganizerView } from "./OrganizerView.jsx";
import { YearCalendarView } from "./YearCalendarView.jsx";
import { AnchoredTaskTimePopover } from "../tasks/AnchoredTaskTimePopover.jsx";
import { CategoryPicker } from "../tasks/CategoryPicker.jsx";
import { InboxTaskRow } from "../tasks/InboxTaskRow.jsx";
import { RecurrencePicker } from "../tasks/RecurrencePicker.jsx";
import { TaskCheck } from "../tasks/TaskCheck.jsx";

const CALENDAR_MODES = [
  { key: "week", label: "周" },
  { key: "month", label: "月" },
  { key: "year", label: "年" },
  { key: "list", label: "列表" },
  { key: "organizer", label: "整理" },
];

export function CalendarView({
  categories,
  inboxTasks,
  pendingFocusTaskId,
  recurrenceRules,
  monthDate,
  selectedDate,
  tasksByDate,
  todayKey,
  onSelectDate,
  onMonthChange,
  onWeekChange,
  onJumpToMonth,
  onCategoryChangeTask,
  onClearPendingFocus,
  onCreateCategory,
  onDeleteTask,
  onEditTask,
  onKeepOverdue,
  onMoveTask,
  onMoveAllOverdue,
  onRecurrenceChange,
  onAddInboxTask,
  onDeleteInboxTask,
  onEditInboxTask,
  onScheduleAllInbox,
  onBatchReschedule,
  onScheduleInboxTask,
  onRescheduleTask,
  onTimeChangeTask,
  onToday,
  onToggleTask,
  onAddTask,
  saveError,
  saveStatus,
  showCompletedTasks,
  onRetrySave,
}) {
  const monthCells = useMemo(() => buildCalendar(monthDate), [monthDate]);
  const weekCells = useMemo(() => buildWeek(selectedDate), [selectedDate]);
  const visibleTasksByDate = useMemo(() => {
    const map = new Map();
    for (const [dateKey, tasks] of Object.entries(tasksByDate)) {
      map.set(
        dateKey,
        sortTasksByTime(
          showCompletedTasks ? tasks : tasks.filter((task) => !task.completed),
        ),
      );
    }
    return map;
  }, [tasksByDate, showCompletedTasks]);
  const selectedKey = toKey(selectedDate);
  const selectedTasks = visibleTasksByDate.get(selectedKey) || [];
  const overdueGroups = useMemo(
    () => getPendingOverdueGroups(tasksByDate, todayKey)
      .map(([dateKey, tasks]) => [dateKey, sortTasksByTime(tasks)]),
    [tasksByDate, todayKey],
  );
  const overdueCount = overdueGroups.reduce((total, [, tasks]) => total + tasks.length, 0);
  const organizerCount = overdueCount + inboxTasks.length;
  const selectedLabel = formatDay(selectedDate);
  const recurrenceLabels = useMemo(
    () => new Map(recurrenceRules.map((rule) => [rule.id, recurrenceLabel(rule)])),
    [recurrenceRules],
  );
  const recurrenceRuleMap = useMemo(
    () => new Map(recurrenceRules.map((rule) => [rule.id, rule])),
    [recurrenceRules],
  );
  const inputRef = useRef(null);
  const collapsePanelButtonRef = useRef(null);
  const composerTimeButtonRef = useRef(null);
  const composerTimeWrapRef = useRef(null);
  const expandPanelButtonRef = useRef(null);
  const monthPickerWrapRef = useRef(null);
  const [draft, setDraft] = useState("");
  const [taskTime, setTaskTime] = useState("");
  const [taskCategoryId, setTaskCategoryId] = useState("");
  const [taskRecurrence, setTaskRecurrence] = useState({
    frequency: "",
    weekdays: [],
    endsOn: "",
  });
  const [inboxDraft, setInboxDraft] = useState("");
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(monthDate.getFullYear());
  const [calendarMode, setCalendarMode] = useState("month");
  const [listTaskFilter, setListTaskFilter] = useState("pending");
  const [dayPanelCollapsed, setDayPanelCollapsed] = useState(false);
  const [overdueOpen, setOverdueOpen] = useState(false);
  const cells = calendarMode === "week" ? weekCells : monthCells;
  const usesMonthPicker = calendarMode === "month" || calendarMode === "list";
  const viewAriaLabel = { week: "周历", month: "月历", year: "年历", list: "日历列表", organizer: "待整理视图" }[calendarMode];
  const previousLabel = { week: "上一周", month: "上个月", year: "上一年", list: "上个月" }[calendarMode];
  const nextLabel = { week: "下一周", month: "下个月", year: "下一年", list: "下个月" }[calendarMode];

  useDismissiblePopover(pickerOpen, monthPickerWrapRef, setPickerOpen);

  useEffect(() => {
    if (!pendingFocusTaskId) return undefined;
    const timer = window.setTimeout(() => {
      onClearPendingFocus?.();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [pendingFocusTaskId, onClearPendingFocus]);

  useEffect(() => {
    function isEditableTarget(target) {
      return target instanceof HTMLElement
        && (target.isContentEditable
          || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
    }
    const handler = (event) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const modeIndex = Number(event.key) - 1;
      if (modeIndex >= 0 && modeIndex < CALENDAR_MODES.length) {
        event.preventDefault();
        setCalendarMode(CALENDAR_MODES[modeIndex].key);
        setPickerOpen(false);
        return;
      }
      if (event.key === "t" || event.key === "T") {
        event.preventDefault();
        onToday();
        setPickerOpen(false);
        return;
      }
      if ((event.key === "n" || event.key === "N") && !isEditableTarget(event.target)) {
        event.preventDefault();
        if (dayPanelCollapsed) {
          expandDayPanel();
          window.requestAnimationFrame(() => inputRef.current?.focus());
        } else {
          inputRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [dayPanelCollapsed, onToday]);

  function togglePicker() {
    setPickerYear(monthDate.getFullYear());
    setPickerOpen((current) => !current);
  }

  function chooseMonth(monthIndex) {
    onJumpToMonth(pickerYear, monthIndex);
    setPickerOpen(false);
  }

  function chooseYear(year) {
    onJumpToMonth(year, monthDate.getMonth());
    setPickerOpen(false);
  }

  function changeVisiblePeriod(delta) {
    if (calendarMode === "week") onWeekChange(delta);
    else if (calendarMode === "year") onJumpToMonth(monthDate.getFullYear() + delta, 0);
    else onMonthChange(delta);
    setPickerOpen(false);
  }

  function openMonthFromYear(monthIndex) {
    onJumpToMonth(monthDate.getFullYear(), monthIndex);
    setCalendarMode("month");
  }

  function returnToToday() {
    onToday();
    setPickerOpen(false);
  }

  function collapseDayPanel() {
    setDayPanelCollapsed(true);
    window.requestAnimationFrame(() => expandPanelButtonRef.current?.focus());
  }

  function expandDayPanel() {
    setDayPanelCollapsed(false);
    window.requestAnimationFrame(() => collapsePanelButtonRef.current?.focus());
  }

  function submitTask(event) {
    event?.preventDefault();
    const title = draft.trim();
    if (!title) {
      inputRef.current?.focus();
      return;
    }
    onAddTask(selectedKey, title, taskTime, taskCategoryId, taskRecurrence);
    setDraft("");
    setTaskTime("");
    setTaskCategoryId("");
    setTaskRecurrence({ frequency: "", weekdays: [], endsOn: "" });
    setTimePickerOpen(false);
    inputRef.current?.focus();
  }

  function submitTaskOnEnter(event) {
    if (event.key !== "Enter") return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    submitTask();
  }

  return (
    <>
      <section
        className={`calendar-pane is-${calendarMode}-mode ${dayPanelCollapsed ? "is-day-panel-collapsed" : ""}`}
        aria-label={viewAriaLabel}
      >
        <header className="calendar-header">
          <div className="calendar-title-area">
            {usesMonthPicker || calendarMode === "year" ? (
              <div className="month-title-wrap" ref={monthPickerWrapRef}>
                <h1>
                  <button
                    aria-expanded={pickerOpen}
                    aria-haspopup="dialog"
                    className="month-title-button"
                    onClick={togglePicker}
                    type="button"
                  >
                    <span>
                      {monthDate.getFullYear()}年
                      {usesMonthPicker ? `${monthDate.getMonth() + 1}月` : ""}
                    </span>
                    <IconChevronDown size={23} stroke={1.45} aria-hidden="true" />
                  </button>
                </h1>

                {pickerOpen ? (
                  <div
                    aria-label={usesMonthPicker ? "选择年份和月份" : "选择年份"}
                    className={`year-month-picker ${usesMonthPicker ? "" : "is-year-only"}`}
                    role="dialog"
                  >
                    <div className="picker-year-row">
                      <button aria-label="上一年" onClick={() => setPickerYear((year) => year - 1)} type="button">
                        <IconChevronLeft size={20} stroke={1.6} />
                      </button>
                      <label className="picker-year-input">
                        <input
                          aria-label="输入年份"
                          max="2100"
                          min="1900"
                          onChange={(event) => {
                            const nextYear = Number(event.target.value);
                            if (nextYear >= 1900 && nextYear <= 2100) setPickerYear(nextYear);
                          }}
                          onKeyDown={(event) => {
                            if (event.key !== "Enter") return;
                            event.preventDefault();
                            chooseYear(pickerYear);
                          }}
                          type="number"
                          value={pickerYear}
                        />
                        <span>年</span>
                      </label>
                      <button aria-label="下一年" onClick={() => setPickerYear((year) => year + 1)} type="button">
                        <IconChevronRight size={20} stroke={1.6} />
                      </button>
                    </div>
                    {usesMonthPicker ? (
                      <div className="picker-month-grid">
                        {MONTHS.map((label, monthIndex) => {
                          const isCurrent = pickerYear === monthDate.getFullYear() && monthIndex === monthDate.getMonth();
                          return (
                            <button
                              aria-label={`${pickerYear}年${monthIndex + 1}月`}
                              aria-pressed={isCurrent}
                              className={isCurrent ? "is-current" : ""}
                              key={label}
                              onClick={() => chooseMonth(monthIndex)}
                              type="button"
                            >{label}</button>
                          );
                        })}
                      </div>
                    ) : (
                      <button className="picker-year-jump" onClick={() => chooseYear(pickerYear)} type="button">
                        跳转到 {pickerYear} 年
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            ) : calendarMode === "organizer" ? (
              <h1>待整理</h1>
            ) : calendarMode === "week" ? (
              <h1 className="week-range-title">{formatWeekRange(weekCells)}</h1>
            ) : null}

          </div>
          <div className="month-actions">
            {calendarMode === "organizer" ? (
              organizerCount ? (
                <button
                  className="today-button organizer-schedule-all"
                  onClick={() => {
                    onScheduleAllInbox();
                    onMoveAllOverdue();
                  }}
                  type="button"
                >全部安排到今天</button>
              ) : null
            ) : (
              <>
                <button className="icon-button" onClick={() => changeVisiblePeriod(-1)} aria-label={previousLabel} type="button">
                  <IconChevronLeft size={19} stroke={1.65} />
                </button>
                <button className="icon-button" onClick={() => changeVisiblePeriod(1)} aria-label={nextLabel} type="button">
                  <IconChevronRight size={19} stroke={1.65} />
                </button>
                <button className="today-button" onClick={returnToToday} type="button">今天</button>
              </>
            )}
            <SaveStatus
              className="save-status"
              error={saveError}
              onRetry={onRetrySave}
              status={saveStatus}
            />
            {dayPanelCollapsed ? (
              <button
                aria-label="展开右侧任务栏"
                className="icon-button day-panel-expand-button"
                onClick={expandDayPanel}
                ref={expandPanelButtonRef}
                title="展开右侧任务栏"
                type="button"
              >
                <IconChevronLeft size={19} stroke={1.65} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </header>

        <div className="calendar-view-toolbar">
          <div className="calendar-mode-switch" role="group" aria-label="日历视图">
            {CALENDAR_MODES.map((mode) => (
              <button
                aria-pressed={calendarMode === mode.key}
                className={calendarMode === mode.key ? "is-active" : ""}
                key={mode.key}
                onClick={() => { setCalendarMode(mode.key); setPickerOpen(false); }}
                type="button"
              >
                {mode.label}
                {mode.key === "organizer" && organizerCount ? (
                  <span className="mode-count" aria-label={`${organizerCount} 项待整理`}>{organizerCount}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>

        {calendarMode === "month" || calendarMode === "week" ? (
          <>
            <div className="weekday-row" aria-hidden="true">
              {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
            </div>

            <div className={`calendar-grid ${calendarMode === "week" ? "is-week-view" : ""} ${cells.length === 42 ? "is-six-weeks" : ""}`}>
              {cells.map((cell, cellIndex) => {
                const isSelected = cell.key === selectedKey;
                const isToday = cell.key === todayKey;
                const tasks = visibleTasksByDate.get(cell.key) || [];
                return (
                  <button
                    className={`day-cell ${cell.inMonth ? "" : "is-outside"} ${isSelected ? "is-selected" : ""}`}
                    key={cell.key}
                    onClick={() => onSelectDate(cell.date)}
                    onDragLeave={(event) => event.currentTarget.classList.remove("is-drop-target")}
                    onDragOver={(event) => {
                      event.preventDefault();
                      event.currentTarget.classList.add("is-drop-target");
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.currentTarget.classList.remove("is-drop-target");
                      const taskId = event.dataTransfer.getData("text/zhaoxi-task-id");
                      const sourceDateKey = event.dataTransfer.getData("text/zhaoxi-task-date");
                      if (!taskId || !sourceDateKey || sourceDateKey === cell.key) return;
                      onRescheduleTask(sourceDateKey, taskId, cell.key);
                    }}
                    type="button"
                    aria-label={`${cell.date.getMonth() + 1}月${cell.date.getDate()}日`}
                  >
                    <span className="day-heading">
                      <span className={`day-number ${isToday ? "is-today" : ""}`}>{cell.date.getDate()}</span>
                      {calendarMode === "week" && (cellIndex === 0 || cell.date.getDate() === 1) ? (
                        <small>{cell.date.getMonth() + 1}月</small>
                      ) : null}
                    </span>
                    <span className="cell-tasks">
                      {(calendarMode === "month" && isSelected ? [] : tasks.slice(0, calendarMode === "week" ? 6 : 2)).map((task) => (
                        <span
                          className={`cell-task ${task.completed ? "is-complete" : ""}`}
                          draggable
                          key={task.id}
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/zhaoxi-task-id", task.id);
                            event.dataTransfer.setData("text/zhaoxi-task-date", cell.key);
                          }}
                        >
                          <IconCircle size={8} stroke={1.8} aria-hidden="true" />
                          {normalizeTaskTime(task.time) ? (
                            <time className="cell-task__time">{normalizeTaskTime(task.time)}</time>
                          ) : null}
                          <span className="cell-task__title" title={task.title}>{task.title}</span>
                        </span>
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : null}

        {calendarMode === "year" ? (
          <YearCalendarView
            monthDate={monthDate}
            onOpenMonth={openMonthFromYear}
            onSelectDate={onSelectDate}
            selectedDate={selectedDate}
            showCompletedTasks={showCompletedTasks}
            tasksByDate={tasksByDate}
          />
        ) : null}

        {calendarMode === "organizer" ? (
          <OrganizerView
            categories={categories}
            inboxTasks={inboxTasks}
            onCategoryChangeTask={onCategoryChangeTask}
            onCreateCategory={onCreateCategory}
            onDeleteInboxTask={onDeleteInboxTask}
            onDeleteTask={onDeleteTask}
            onEditInboxTask={onEditInboxTask}
            onEditTask={onEditTask}
            onKeepOverdue={onKeepOverdue}
            onRecurrenceChange={onRecurrenceChange}
            onRescheduleTask={onRescheduleTask}
            onScheduleInboxTask={onScheduleInboxTask}
            onBatchReschedule={onBatchReschedule}
            onToggleTask={onToggleTask}
            overdueGroups={overdueGroups}
            recurrenceRules={recurrenceRules}
            todayKey={todayKey}
          />
        ) : null}

        {calendarMode === "list" ? (
          <ListCalendarView
            categories={categories}
            filter={listTaskFilter}
            monthDate={monthDate}
            onCategoryChangeTask={onCategoryChangeTask}
            onCreateCategory={onCreateCategory}
            onDeleteTask={onDeleteTask}
            onEditTask={onEditTask}
            onFilterChange={setListTaskFilter}
            onMoveTask={onMoveTask}
            onRecurrenceChange={onRecurrenceChange}
            onRescheduleTask={onRescheduleTask}
            onSelectDate={onSelectDate}
            onTimeChangeTask={onTimeChangeTask}
            onToggleTask={onToggleTask}
            selectedDate={selectedDate}
            recurrenceRules={recurrenceRules}
            tasksByDate={tasksByDate}
            todayKey={todayKey}
          />
        ) : null}
      </section>

      <aside
        aria-hidden={dayPanelCollapsed}
        aria-label="当日计划"
        className={`day-panel ${dayPanelCollapsed ? "is-collapsed" : ""}`}
      >
        <header className="day-panel-header">
          <h2>{selectedLabel.date}</h2>
          <span>{selectedLabel.weekday}</span>
          <button
            aria-label="折叠右侧任务栏"
            className="day-panel-collapse-button"
            onClick={collapseDayPanel}
            ref={collapsePanelButtonRef}
            title="折叠右侧任务栏"
            type="button"
          >
            <IconChevronRight size={18} stroke={1.65} aria-hidden="true" />
          </button>
        </header>

        {selectedKey === todayKey && organizerCount ? (
          <section className={`overdue-organizer ${overdueOpen ? "is-open" : ""}`}>
            <div className="overdue-heading">
              <button
                aria-expanded={overdueOpen}
                className="overdue-toggle"
                onClick={() => setOverdueOpen((current) => !current)}
                type="button"
              >
                <IconCalendarEvent size={17} stroke={1.5} aria-hidden="true" />
                <span>有 {organizerCount} 项待整理</span>
                <IconChevronDown size={16} stroke={1.5} aria-hidden="true" />
              </button>
              <button
                className="overdue-move-all"
                onClick={() => {
                  onScheduleAllInbox();
                  onMoveAllOverdue();
                }}
                type="button"
              >全部安排到今天</button>
            </div>
            {overdueOpen ? (
              <div className="overdue-groups">
                <div className="overdue-group inbox-group">
                  <div className="overdue-group__heading">
                    <span className="overdue-date">待安排</span>
                    <span>{inboxTasks.length} 项</span>
                  </div>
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
                  <form
                    className="inbox-inline-add"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const title = inboxDraft.trim();
                      if (!title) return;
                      onAddInboxTask(title);
                      setInboxDraft("");
                    }}
                  >
                    <IconPlus size={16} stroke={1.65} aria-hidden="true" />
                    <input
                      aria-label="添加待安排任务"
                      onChange={(event) => setInboxDraft(event.target.value)}
                      placeholder="添加待安排任务"
                      value={inboxDraft}
                    />
                  </form>
                </div>
                {overdueGroups.length ? (
                  <div className="overdue-section-label">过期未完成</div>
                ) : null}
                {overdueGroups.map(([dateKey, tasks]) => (
                  <div className="overdue-group" key={dateKey}>
                    <span className="overdue-date">{formatOverdueDateLabel(dateKey, todayKey)}</span>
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
                        recurrence={recurrenceLabels.get(task.recurrenceId)}
                        recurrenceRule={task.recurrenceId
                          ? { ...recurrenceRuleMap.get(task.recurrenceId), occurrenceDate: task.occurrenceDate || dateKey }
                          : undefined}
                        time={task.time}
                        todayKey={todayKey}
                      />
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <div className="day-task-list">
          {selectedTasks.length ? selectedTasks.map((task) => (
            <TaskCheck
              categories={categories}
              categoryId={task.categoryId}
              completed={task.completed}
              expandable
              focused={pendingFocusTaskId === task.id}
              id={task.id}
              key={task.id}
              label={task.title}
              onCategoryChange={(categoryId) => onCategoryChangeTask(selectedKey, task.id, categoryId)}
              onCreateCategory={onCreateCategory}
              onDelete={() => onDeleteTask(selectedKey, task.id)}
              onEdit={(title) => onEditTask(selectedKey, task.id, title)}
              onMove={(sourceId, targetId) => onMoveTask(selectedKey, sourceId, targetId)}
              onRecurrenceChange={(updates) => onRecurrenceChange(selectedKey, task.id, updates)}
              onReschedule={(targetDateKey) => onRescheduleTask(selectedKey, task.id, targetDateKey)}
              onTimeChange={(time) => onTimeChangeTask(selectedKey, task.id, time)}
              onToggle={() => onToggleTask(selectedKey, task.id)}
              recurrence={recurrenceLabels.get(task.recurrenceId)}
              recurrenceRule={task.recurrenceId
                ? { ...recurrenceRuleMap.get(task.recurrenceId), occurrenceDate: task.occurrenceDate || selectedKey }
                : undefined}
              sourceDateKey={selectedKey}
              time={task.time}
              todayKey={todayKey}
            />
          )) : <p className="empty-copy">这一天还没有安排。</p>}
        </div>

        <form className="add-task-form" onSubmit={submitTask}>
          <button className="task-composer__add" type="submit" aria-label="添加当天任务">
            <IconPlus size={18} stroke={1.65} aria-hidden="true" />
          </button>
          <input
            className="task-composer__title"
            aria-label="新任务标题"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={submitTaskOnEnter}
            placeholder="添加任务"
            ref={inputRef}
            value={draft}
          />
          <div
            className={`task-composer__time-wrap ${taskTime ? "has-time" : ""}`}
            ref={composerTimeWrapRef}
          >
            <button
              aria-expanded={timePickerOpen}
              aria-label={taskTime ? `任务时间 ${taskTime}，点击修改` : "为任务添加具体时间"}
              className="task-composer__time"
              onClick={() => setTimePickerOpen((current) => !current)}
              ref={composerTimeButtonRef}
              title={taskTime ? `任务时间 ${taskTime}` : "添加具体时间"}
              type="button"
            >
              <IconClock size={18} stroke={1.55} aria-hidden="true" />
              <span>{taskTime || "时间"}</span>
            </button>
            <AnchoredTaskTimePopover
              ariaLabel="设置新任务时间"
              containerRef={composerTimeWrapRef}
              inputLabel="直接输入新任务时间"
              onChange={(nextTime) => {
                setTaskTime(nextTime);
                setTimePickerOpen(false);
              }}
              onClear={() => {
                setTaskTime("");
                setTimePickerOpen(false);
              }}
              onClose={setTimePickerOpen}
              open={timePickerOpen}
              triggerRef={composerTimeButtonRef}
              value={taskTime}
            />
          </div>
          <CategoryPicker
            categories={categories}
            label="新任务"
            onChange={setTaskCategoryId}
            onCreate={onCreateCategory}
            showLabel
            value={taskCategoryId}
          />
          <RecurrencePicker
            dateKey={selectedKey}
            onChange={setTaskRecurrence}
            value={taskRecurrence}
          />
        </form>
      </aside>
    </>
  );
}
