import { useMemo } from "react";
import { MONTHS, WEEKDAYS, buildMiniMonth, toKey } from "../data/dates.js";

export function YearCalendarView({ monthDate, onOpenMonth, onSelectDate, selectedDate, showCompletedTasks, tasksByDate }) {
  const year = monthDate.getFullYear();
  const selectedKey = toKey(selectedDate);
  const monthBuckets = useMemo(() => {
    const buckets = Array.from({ length: 12 }, () => ({ tasks: [], completed: 0 }));
    const prefix = `${year}-`;
    for (const [dateKey, tasks] of Object.entries(tasksByDate)) {
      if (!dateKey.startsWith(prefix)) continue;
      const bucket = buckets[Number(dateKey.slice(5, 7)) - 1];
      if (!bucket) continue;
      for (const task of tasks) {
        bucket.tasks.push(task);
        if (task.completed) bucket.completed += 1;
      }
    }
    return buckets;
  }, [tasksByDate, year]);

  return (
    <div className="year-calendar-view" aria-label={`${year}年任务概览`}>
      {MONTHS.map((monthLabel, monthIndex) => {
        const monthTasks = monthBuckets[monthIndex].tasks;
        const completedCount = monthBuckets[monthIndex].completed;
        const miniDays = buildMiniMonth(year, monthIndex);

        return (
          <section className="year-month-card" key={monthLabel}>
            <button className="year-month-heading" onClick={() => onOpenMonth(monthIndex)} type="button">
              <strong>{monthLabel}</strong>
              <span>{monthTasks.length ? `${completedCount}/${monthTasks.length} 完成` : "暂无任务"}</span>
            </button>
            <div className="mini-weekdays" aria-hidden="true">
              {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
            </div>
            <div className="mini-month-days">
              {miniDays.map((date, index) => {
                if (!date) return <span className="mini-day is-empty" key={`empty-${index}`} />;
                const dateKey = toKey(date);
                const tasks = tasksByDate[dateKey] || [];
                const visibleTasks = showCompletedTasks ? tasks : tasks.filter((task) => !task.completed);
                const allComplete = visibleTasks.length > 0 && visibleTasks.every((task) => task.completed);
                return (
                  <button
                    aria-label={`${year}年${monthIndex + 1}月${date.getDate()}日，${visibleTasks.length}项任务`}
                    className={`${visibleTasks.length ? "has-tasks" : ""} ${allComplete ? "is-complete" : ""} ${dateKey === selectedKey ? "is-selected" : ""}`}
                    key={dateKey}
                    onClick={() => onSelectDate(date)}
                    type="button"
                  >{date.getDate()}</button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
