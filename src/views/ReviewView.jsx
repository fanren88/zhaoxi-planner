import { useMemo, useState } from "react";
import { IconCheck, IconChevronLeft, IconChevronRight, IconCircle } from "@tabler/icons-react";
import { WEEKDAYS, toKey } from "../data/dates.js";
import { buildPeriodDefinition, shiftPeriodDate, startOfWeek } from "../data/periods.js";
import { SaveStatus } from "../components/SaveStatus.jsx";

function ReviewSection({ title, empty, children }) {
  const hasChildren = Array.isArray(children)
    ? children.flat(Infinity).some(Boolean)
    : Boolean(children);
  return (
    <div className="review-section">
      <h2 className="review-section__title">{title}</h2>
      <div className="review-panel">
        {hasChildren ? children : <p className="review-empty">{empty}</p>}
      </div>
    </div>
  );
}

export function ReviewView({
  tasksByDate,
  plans,
  weekReviews,
  onUpdateReview,
  saveStatus,
  saveError,
  onRetrySave,
}) {
  const [anchor, setAnchor] = useState(() => new Date());
  const definition = buildPeriodDefinition("week", anchor);
  const periodKey = definition.periodKey;

  const weekTasks = useMemo(() => {
    const start = startOfWeek(anchor);
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const key = toKey(d);
      for (const t of tasksByDate[key] || []) {
        out.push({ ...t, dateKey: key, weekday: WEEKDAYS[i] });
      }
    }
    return out;
  }, [anchor, tasksByDate]);

  const planTasks = plans.week?.[periodKey]?.tasks || [];
  const reviewText = weekReviews[periodKey] || "";

  function changeWeek(delta) {
    setAnchor((current) => shiftPeriodDate("week", current, delta));
  }
  function returnToCurrentWeek() {
    setAnchor(new Date());
  }

  const planPendingTasks = planTasks.filter((t) => !t.completed);
  const planDoneTasks = planTasks.filter((t) => t.completed);
  const weekDoneTasks = weekTasks.filter((t) => t.completed);
  const weekPendingTasks = weekTasks.filter((t) => !t.completed);

  return (
    <section className="focus-page review-page">
      <div className="plan-heading-row">
        <div>
          <p className="eyebrow">{definition.range}</p>
          <h1>{definition.title} 回顾</h1>
        </div>
        <div className="plan-period-actions">
          <SaveStatus
            className="plan-save-status"
            error={saveError}
            onRetry={onRetrySave}
            status={saveStatus}
          />
          <button className="icon-button" onClick={() => changeWeek(-1)} aria-label="上一周" type="button">
            <IconChevronLeft size={19} stroke={1.65} />
          </button>
          <button className="icon-button" onClick={() => changeWeek(1)} aria-label="下一周" type="button">
            <IconChevronRight size={19} stroke={1.65} />
          </button>
          <button className="today-button" onClick={returnToCurrentWeek} type="button">
            本周
          </button>
        </div>
      </div>

      <ReviewSection title="周计划完成情况" empty="本周还没有周计划任务。">
        {planPendingTasks.map((task) => (
          <div className="review-task" key={task.id}>
            <IconCircle size={16} stroke={1.5} aria-hidden="true" />
            <span>{task.title}</span>
          </div>
        ))}
        {planDoneTasks.length > 0 && planPendingTasks.length > 0 ? (
          <p className="review-group-label">已完成</p>
        ) : null}
        {planDoneTasks.map((task) => (
          <div className="review-task is-done" key={task.id}>
            <IconCheck size={16} stroke={1.7} aria-hidden="true" />
            <span>{task.title}</span>
          </div>
        ))}
      </ReviewSection>

      <ReviewSection title="本周日任务" empty="本周还没有日任务。">
        {weekDoneTasks.length > 0 ? (
          <>
            <p className="review-group-label">已完成</p>
            {weekDoneTasks.map((task) => (
              <div className="review-task is-done" key={`${task.dateKey}-${task.id}`}>
                <IconCheck size={16} stroke={1.7} aria-hidden="true" />
                <span>{task.title}</span>
                <small>{task.weekday}</small>
              </div>
            ))}
          </>
        ) : null}
        {weekPendingTasks.length > 0 ? (
          <>
            <p className="review-group-label">未完成</p>
            {weekPendingTasks.map((task) => (
              <div className="review-task" key={`${task.dateKey}-${task.id}`}>
                <IconCircle size={16} stroke={1.5} aria-hidden="true" />
                <span>{task.title}</span>
                <small>{task.weekday}</small>
              </div>
            ))}
          </>
        ) : null}
      </ReviewSection>

      <div className="review-section review-summary">
        <label className="review-section__title" htmlFor={`review-${periodKey}`}>本周总结</label>
        <textarea
          id={`review-${periodKey}`}
          className="plan-note"
          onChange={(event) => onUpdateReview(periodKey, event.target.value)}
          placeholder="写几句本周的亮点、反思、下周想做的事…"
          value={reviewText}
        />
      </div>
    </section>
  );
}
