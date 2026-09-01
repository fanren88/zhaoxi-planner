import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconChevronDown, IconChevronLeft, IconChevronRight, IconPlus } from "@tabler/icons-react";
import { MONTHS, WEEKDAYS, buildCalendar, periodKeyToDate } from "../data/dates.js";
import { buildPeriodDefinition, currentPeriodLabel, shiftPeriodDate } from "../data/periods.js";
import { useAnchoredPopover, useDismissiblePopover } from "../hooks/usePopovers.js";
import { SaveStatus } from "../components/SaveStatus.jsx";
import { TaskCheck } from "../tasks/TaskCheck.jsx";

function LongTermGoalsView({
  focusRequest,
  goals,
  onAdd,
  onDelete,
  onMove,
  onToggle,
  onUpdate,
}) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef(null);

  function submitGoal(event) {
    event.preventDefault();
    const title = draft.trim();
    if (!title) {
      inputRef.current?.focus();
      return;
    }
    onAdd(title);
    setDraft("");
    inputRef.current?.focus();
  }

  return (
    <div className="long-term-goals">
      <div className="long-term-heading">
        <p className="eyebrow">没有截止日期</p>
        <h1>长期目标</h1>
        <p className="long-term-intro">
          记录未来想实现的事情。它们不会进入日历，也不会参与完成率统计。
        </p>
      </div>
      <form className="goal-add-form" onSubmit={submitGoal}>
        <IconPlus size={18} stroke={1.65} aria-hidden="true" />
        <input
          aria-label="新增长期目标"
          onChange={(event) => setDraft(event.target.value)}
          placeholder="记下一件未来想实现的事"
          ref={inputRef}
          value={draft}
        />
        <button type="submit">记录</button>
      </form>
      <div className="focus-list goal-list">
        {goals.length ? goals.map((goal) => (
          <TaskCheck
            completed={goal.status === "achieved"}
            focused={focusRequest?.goalId === goal.id}
            id={goal.id}
            key={goal.id}
            label={goal.title}
            onDelete={() => onDelete(goal.id)}
            onEdit={(title) => onUpdate(goal.id, { title })}
            onMove={onMove}
            onToggle={() => onToggle(goal.id)}
          />
        )) : (
          <div className="goal-empty">
            <p>还没有长期目标。</p>
            <span>先记录下来，不需要现在就决定什么时候完成。</span>
          </div>
        )}
      </div>
    </div>
  );
}

function planHasContent(storedPlan) {
  return Boolean(
    storedPlan?.note?.trim()
    || storedPlan?.tasks?.length,
  );
}

function PeriodNavigator({
  anchor,
  containerRef,
  currentPeriodKey,
  onClose,
  onSelect,
  open,
  period,
  plans,
  triggerRef,
}) {
  const layerRef = useRef(null);
  const [contentOnly, setContentOnly] = useState(false);
  const [navigatorYear, setNavigatorYear] = useState(anchor.getFullYear());
  const [navigatorMonth, setNavigatorMonth] = useState(anchor.getMonth());
  const position = useAnchoredPopover(
    open,
    triggerRef,
    layerRef,
    "start",
    ".plan-page",
  );

  useDismissiblePopover(open, containerRef, onClose, layerRef);

  useEffect(() => {
    if (!open) return;
    setNavigatorYear(anchor.getFullYear());
    setNavigatorMonth(anchor.getMonth());
  }, [anchor, open, period]);

  if (!open) return null;

  const periodPlans = plans[period] || {};
  const existingEntries = Object.entries(periodPlans)
    .filter(([, storedPlan]) => planHasContent(storedPlan))
    .map(([periodKey, storedPlan]) => {
      const date = periodKeyToDate(period, periodKey);
      return {
        date,
        definition: buildPeriodDefinition(period, date),
        periodKey,
        storedPlan,
      };
    })
    .sort((left, right) => right.date - left.date);

  const dataYears = Object.keys(periodPlans)
    .map((periodKey) => periodKeyToDate(period, periodKey).getFullYear())
    .filter(Number.isFinite);
  const minimumYear = Math.min(new Date().getFullYear() - 8, navigatorYear - 4, ...dataYears);
  const maximumYear = Math.max(new Date().getFullYear() + 8, navigatorYear + 4, ...dataYears);
  const yearOptions = Array.from(
    { length: maximumYear - minimumYear + 1 },
    (_, index) => minimumYear + index,
  );

  const monthDate = new Date(navigatorYear, navigatorMonth, 1, 12);
  const weekRows = buildCalendar(monthDate).reduce((rows, cell, index) => {
    if (index % 7 === 0) rows.push([]);
    rows.at(-1).push(cell);
    return rows;
  }, []);
  const yearGridStart = Math.floor(navigatorYear / 12) * 12;

  function chooseDate(date) {
    onSelect(date);
    onClose(false);
  }

  function changeNavigatorMonth(delta) {
    const next = new Date(navigatorYear, navigatorMonth + delta, 1, 12);
    setNavigatorYear(next.getFullYear());
    setNavigatorMonth(next.getMonth());
  }

  function renderExistingPlans() {
    if (!existingEntries.length) {
      return (
        <div className="period-navigator__empty">
          还没有保存过{period === "week" ? "周" : period === "month" ? "月" : "年"}计划。
        </div>
      );
    }
    return (
      <div className="period-navigator__content-list">
        {existingEntries.map(({ date, definition, periodKey, storedPlan }) => {
          const taskCount = storedPlan.tasks?.length || 0;
          return (
            <button
              className={periodKey === currentPeriodKey ? "is-current" : ""}
              key={periodKey}
              onClick={() => chooseDate(date)}
              type="button"
            >
              <span>
                <strong>{definition.title}</strong>
                <small>{definition.range}</small>
              </span>
              <em>
                {taskCount ? `${taskCount} 项` : "有说明"}
              </em>
            </button>
          );
        })}
      </div>
    );
  }

  function renderWeekPicker() {
    return (
      <>
        <div className="period-navigator__date-controls">
          <button aria-label="上个月" onClick={() => changeNavigatorMonth(-1)} type="button">
            <IconChevronLeft size={16} stroke={1.65} aria-hidden="true" />
          </button>
          <div>
            <select
              aria-label="选择年份"
              onChange={(event) => setNavigatorYear(Number(event.target.value))}
              value={navigatorYear}
            >
              {yearOptions.map((year) => <option key={year} value={year}>{year}年</option>)}
            </select>
            <select
              aria-label="选择月份"
              onChange={(event) => setNavigatorMonth(Number(event.target.value))}
              value={navigatorMonth}
            >
              {MONTHS.map((month, index) => <option key={month} value={index}>{month}</option>)}
            </select>
          </div>
          <button aria-label="下个月" onClick={() => changeNavigatorMonth(1)} type="button">
            <IconChevronRight size={16} stroke={1.65} aria-hidden="true" />
          </button>
        </div>
        <div className="period-week-picker">
          <div className="period-week-picker__weekdays" aria-hidden="true">
            <span>周</span>
            {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
          </div>
          {weekRows.map((cells) => {
            const weekDefinition = buildPeriodDefinition("week", cells[0].date);
            const storedPlan = plans.week?.[weekDefinition.periodKey];
            const isCurrent = weekDefinition.periodKey === currentPeriodKey;
            return (
              <button
                aria-label={`${weekDefinition.title}，${weekDefinition.range}`}
                className={`${isCurrent ? "is-current" : ""}${planHasContent(storedPlan) ? " has-content" : ""}`}
                key={weekDefinition.periodKey}
                onClick={() => chooseDate(cells[0].date)}
                type="button"
              >
                <strong>{weekDefinition.title.replaceAll(" ", "").replace("第", "").replace("周", "")}</strong>
                {cells.map((cell) => (
                  <span className={cell.inMonth ? "" : "is-outside"} key={cell.key}>
                    {cell.date.getDate()}
                  </span>
                ))}
              </button>
            );
          })}
        </div>
      </>
    );
  }

  function renderMonthPicker() {
    return (
      <>
        <div className="period-navigator__range-controls">
          <button aria-label="上一年" onClick={() => setNavigatorYear((year) => year - 1)} type="button">
            <IconChevronLeft size={16} stroke={1.65} aria-hidden="true" />
          </button>
          <select
            aria-label="选择年份"
            onChange={(event) => setNavigatorYear(Number(event.target.value))}
            value={navigatorYear}
          >
            {yearOptions.map((year) => <option key={year} value={year}>{year}年</option>)}
          </select>
          <button aria-label="下一年" onClick={() => setNavigatorYear((year) => year + 1)} type="button">
            <IconChevronRight size={16} stroke={1.65} aria-hidden="true" />
          </button>
        </div>
        <div className="period-month-picker">
          {MONTHS.map((month, monthIndex) => {
            const date = new Date(navigatorYear, monthIndex, 1, 12);
            const definition = buildPeriodDefinition("month", date);
            const storedPlan = plans.month?.[definition.periodKey];
            return (
              <button
                className={`${definition.periodKey === currentPeriodKey ? "is-current" : ""}${planHasContent(storedPlan) ? " has-content" : ""}`}
                key={month}
                onClick={() => chooseDate(date)}
                type="button"
              >
                {month}
              </button>
            );
          })}
        </div>
      </>
    );
  }

  function renderYearPicker() {
    return (
      <>
        <div className="period-navigator__range-controls">
          <button aria-label="前十二年" onClick={() => setNavigatorYear((year) => year - 12)} type="button">
            <IconChevronLeft size={16} stroke={1.65} aria-hidden="true" />
          </button>
          <strong>{yearGridStart}—{yearGridStart + 11}</strong>
          <button aria-label="后十二年" onClick={() => setNavigatorYear((year) => year + 12)} type="button">
            <IconChevronRight size={16} stroke={1.65} aria-hidden="true" />
          </button>
        </div>
        <div className="period-year-picker">
          {Array.from({ length: 12 }, (_, index) => yearGridStart + index).map((year) => {
            const date = new Date(year, 0, 1, 12);
            const definition = buildPeriodDefinition("year", date);
            const storedPlan = plans.year?.[definition.periodKey];
            return (
              <button
                className={`${definition.periodKey === currentPeriodKey ? "is-current" : ""}${planHasContent(storedPlan) ? " has-content" : ""}`}
                key={year}
                onClick={() => chooseDate(date)}
                type="button"
              >
                {year}
              </button>
            );
          })}
        </div>
      </>
    );
  }

  return createPortal(
    <div
      aria-label={`选择${period === "week" ? "周" : period === "month" ? "月" : "年"}计划周期`}
      className="period-navigator"
      ref={layerRef}
      role="dialog"
      style={position}
    >
      <div className="period-navigator__modes" role="group" aria-label="周期显示范围">
        <button
          aria-pressed={!contentOnly}
          className={!contentOnly ? "is-active" : ""}
          onClick={() => setContentOnly(false)}
          type="button"
        >
          全部周期
        </button>
        <button
          aria-pressed={contentOnly}
          className={contentOnly ? "is-active" : ""}
          onClick={() => setContentOnly(true)}
          type="button"
        >
          已有计划
        </button>
      </div>
      {contentOnly
        ? renderExistingPlans()
        : period === "week"
          ? renderWeekPicker()
          : period === "month"
            ? renderMonthPicker()
            : renderYearPicker()}
    </div>,
    document.body,
  );
}

export function PlanView({
  goals,
  onAddGoal,
  onAddTask,
  onDeleteGoal,
  onDeleteTask,
  onEditGoal,
  onEditTask,
  onMoveGoal,
  onMoveTask,
  onNoteChange,
  onToggleGoal,
  onToggleTask,
  plans,
  onRetrySave,
  saveError,
  saveStatus,
  showCompletedTasks,
  focusRequest,
}) {
  const [period, setPeriod] = useState("week");
  const [anchors, setAnchors] = useState(() => {
    const today = new Date();
    return { week: today, month: today, year: today };
  });
  const [draft, setDraft] = useState("");
  const [periodNavigatorOpen, setPeriodNavigatorOpen] = useState(false);
  const inputRef = useRef(null);
  const periodNavigatorWrapRef = useRef(null);
  const periodTriggerRef = useRef(null);
  const isLongTerm = period === "long-term";
  const definition = isLongTerm ? null : buildPeriodDefinition(period, anchors[period]);
  const storedPlan = definition ? plans[period]?.[definition.periodKey] : null;
  const plan = definition ? {
    ...definition,
    ...storedPlan,
    periodKey: definition.periodKey,
    title: definition.title,
    range: definition.range,
    note: storedPlan?.note || "",
    tasks: storedPlan?.tasks || [],
  } : null;

  useEffect(() => {
    setDraft("");
    setPeriodNavigatorOpen(false);
  }, [period, plan?.periodKey]);

  useEffect(() => {
    if (!focusRequest) return;
    setPeriod(focusRequest.period);
    if (focusRequest.period === "long-term") return;
    setAnchors((current) => ({
      ...current,
      [focusRequest.period]: periodKeyToDate(focusRequest.period, focusRequest.periodKey),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);

  function changePeriod(delta) {
    setAnchors((current) => ({
      ...current,
      [period]: shiftPeriodDate(period, current[period], delta),
    }));
  }

  function returnToCurrentPeriod() {
    setAnchors((current) => ({ ...current, [period]: new Date() }));
  }

  function selectPeriod(date) {
    setAnchors((current) => ({ ...current, [period]: date }));
  }

  function submitTask(event) {
    event?.preventDefault();
    const title = draft.trim();
    if (!title) {
      inputRef.current?.focus();
      return;
    }
    onAddTask(period, plan, title);
    setDraft("");
    inputRef.current?.focus();
  }

  function submitTaskOnEnter(event) {
    if (event.key !== "Enter") return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    submitTask();
  }

  return (
    <section className="focus-page plan-page">
      <div className="plan-toolbar">
        <div className="period-tabs" aria-label="计划周期">
          {[{ key: "week", label: "周" }, { key: "month", label: "月" }, { key: "year", label: "年" }, { key: "long-term", label: "长期" }].map((item) => (
            <button
              className={period === item.key ? "is-active" : ""}
              key={item.key}
              onClick={() => setPeriod(item.key)}
              type="button"
            >{item.label}</button>
          ))}
        </div>
        <SaveStatus
          className="plan-save-status"
          error={saveError}
          onRetry={onRetrySave}
          status={saveStatus}
        />
      </div>
      {isLongTerm ? (
        <LongTermGoalsView
          focusRequest={focusRequest}
          goals={goals}
          onAdd={onAddGoal}
          onDelete={onDeleteGoal}
          onMove={onMoveGoal}
          onToggle={onToggleGoal}
          onUpdate={onEditGoal}
        />
      ) : (
        <>
          <div className="plan-heading-row">
            <div className="plan-heading-copy" ref={periodNavigatorWrapRef}>
              <p className="eyebrow">{plan.range}</p>
              <h1>
                <button
                  aria-expanded={periodNavigatorOpen}
                  className="plan-period-trigger"
                  onClick={() => setPeriodNavigatorOpen((current) => !current)}
                  ref={periodTriggerRef}
                  type="button"
                >
                  {plan.title}
                  <IconChevronDown size={22} stroke={1.55} aria-hidden="true" />
                </button>
              </h1>
              <PeriodNavigator
                anchor={anchors[period]}
                containerRef={periodNavigatorWrapRef}
                currentPeriodKey={plan.periodKey}
                onClose={setPeriodNavigatorOpen}
                onSelect={selectPeriod}
                open={periodNavigatorOpen}
                period={period}
                plans={plans}
                triggerRef={periodTriggerRef}
              />
            </div>
            <div className="plan-period-actions">
              <button className="icon-button" onClick={() => changePeriod(-1)} aria-label={`上一个${period === "week" ? "周" : period === "month" ? "月" : "年"}`} type="button">
                <IconChevronLeft size={19} stroke={1.65} />
              </button>
              <button className="icon-button" onClick={() => changePeriod(1)} aria-label={`下一个${period === "week" ? "周" : period === "month" ? "月" : "年"}`} type="button">
                <IconChevronRight size={19} stroke={1.65} />
              </button>
              <button className="today-button" onClick={returnToCurrentPeriod} type="button">
                {currentPeriodLabel(period)}
              </button>
            </div>
          </div>
          <textarea
            className="plan-note"
            onChange={(event) => onNoteChange(period, plan, event.target.value)}
            placeholder="写下这个周期最重要的想法…"
            value={plan.note}
            aria-label={`${plan.title}计划说明`}
          />
          <div className="focus-list plan-list">
            {plan.tasks.filter((task) => showCompletedTasks || !task.completed).length
              ? plan.tasks.filter((task) => showCompletedTasks || !task.completed).map((task) => (
              <TaskCheck
                completed={task.completed}
                id={task.id}
                key={task.id}
                label={task.title}
                onDelete={() => onDeleteTask(period, plan, task.id)}
                onEdit={(title) => onEditTask(period, plan, task.id, title)}
                onMove={(sourceId, targetId) => onMoveTask(period, plan, sourceId, targetId)}
                onToggle={() => onToggleTask(period, plan, task.id)}
              />
            )) : <p className="plan-empty-copy">这个周期还没有要显示的任务。</p>}
          </div>
          <form className="add-task-form plan-add-task" onSubmit={submitTask}>
            <button className="task-composer__add" type="submit" aria-label={`向${plan.title}添加任务`}>
              <IconPlus size={18} stroke={1.65} aria-hidden="true" />
            </button>
            <input
              aria-label={`${plan.title}新任务标题`}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={submitTaskOnEnter}
              placeholder="添加任务"
              ref={inputRef}
              value={draft}
            />
          </form>
        </>
      )}
    </section>
  );
}
