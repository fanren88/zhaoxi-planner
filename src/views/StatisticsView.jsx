import { useMemo, useState } from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { getTaskStatistics } from "../data/statistics.js";
import { shiftPeriodDate } from "../data/periods.js";

const RING_RADIUS = 54;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatDelta(delta) {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

function deltaTone(delta) {
  if (delta > 0) return "is-up";
  if (delta < 0) return "is-down";
  return "";
}

function MetricDelta({ label, previous, fewerIsBetter = false }) {
  if (previous == null) return null;
  const delta = label - previous;
  if (delta === 0) {
    return <span className="statistics-metric__delta is-flat">与上期持平</span>;
  }
  const up = delta > 0;
  const improved = fewerIsBetter ? !up : up;
  return (
    <span className={`statistics-metric__delta ${improved ? "is-up" : "is-down"}`}>
      {up ? "▲" : "▼"} {formatDelta(Math.abs(delta))} 较上期
    </span>
  );
}

export function StatisticsView({ categories, tasksByDate }) {
  const [scope, setScope] = useState("month");
  const [anchor, setAnchor] = useState(() => new Date());
  const today = useMemo(() => new Date(), []);
  const statistics = useMemo(
    () => getTaskStatistics({
      anchor,
      categories,
      scope,
      tasksByDate,
      today,
    }),
    [anchor, categories, scope, tasksByDate, today],
  );
  const scopeOptions = [
    { id: "week", label: "本周" },
    { id: "month", label: "本月" },
    { id: "year", label: "今年" },
    { id: "all", label: "全部" },
  ];
  const maximumTrendTotal = Math.max(
    1,
    ...statistics.trend.map((bucket) => bucket.total),
  );
  const maximumCategoryCompleted = Math.max(
    1,
    ...statistics.categories.map((category) => category.completed),
  );
  const todayKey = useMemo(() => {
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }, [today]);
  const rateDelta = statistics.summary.completionRate - statistics.previous.completionRate;
  const ringDash = (statistics.summary.completionRate / 100) * RING_CIRCUMFERENCE;
  // “全部”没有上一个可比周期，增量标注只在周/月/年范围显示。
  const comparablePrevious = scope === "all" ? null : statistics.previous;

  function changeRange(delta) {
    if (scope === "all") return;
    setAnchor((current) => shiftPeriodDate(scope, current, delta));
  }

  function returnToCurrentRange() {
    setAnchor(new Date());
  }

  return (
    <section className="focus-page statistics-page">
      <div className="statistics-frame">
        <header className="statistics-hero">
          <div>
            <p className="eyebrow">数据概览</p>
            <h1>统计</h1>
            <p className="statistics-hero__copy">
              按每日任务所属日期计算，未来任务不进入结果。
            </p>
          </div>
          <div className="statistics-scope" role="group" aria-label="统计范围">
            {scopeOptions.map((option) => (
              <button
                aria-pressed={scope === option.id}
                className={scope === option.id ? "is-active" : ""}
                key={option.id}
                onClick={() => setScope(option.id)}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
        </header>

        <div className="statistics-period">
          <strong>{statistics.range.label}</strong>
          {scope !== "all" ? (
            <div className="plan-period-actions">
              <button
                className="icon-button"
                onClick={() => changeRange(-1)}
                aria-label={`上一个${statistics.range.currentLabel.slice(1)}`}
                type="button"
              >
                <IconChevronLeft size={19} stroke={1.65} />
              </button>
              <button
                className="icon-button"
                onClick={() => changeRange(1)}
                aria-label={`下一个${statistics.range.currentLabel.slice(1)}`}
                type="button"
              >
                <IconChevronRight size={19} stroke={1.65} />
              </button>
              <button className="today-button" onClick={returnToCurrentRange} type="button">
                {statistics.range.currentLabel}
              </button>
            </div>
          ) : (
            <span>截至今天</span>
          )}
        </div>

        <section
          aria-label={`每日任务统计：已完成 ${statistics.summary.completed} 项，未完成 ${statistics.summary.pending} 项，完成率 ${statistics.summary.completionRate}%`}
          className="statistics-overview"
        >
          <div className="statistics-overview__ring">
            <svg
              aria-hidden="true"
              className="statistics-ring"
              viewBox="0 0 140 140"
            >
              <circle className="statistics-ring__track" cx="70" cy="70" r={RING_RADIUS} />
              <circle
                className="statistics-ring__value"
                cx="70"
                cy="70"
                r={RING_RADIUS}
                strokeDasharray={`${ringDash} ${RING_CIRCUMFERENCE - ringDash}`}
              />
            </svg>
            <div className="statistics-ring__label">
              <strong>{statistics.summary.completionRate}<small>%</small></strong>
              <span>完成率</span>
            </div>
            {statistics.previous.total ? (
              <span
                className={`statistics-ring__delta ${deltaTone(rateDelta)}`}
                title={`上期完成率 ${statistics.previous.completionRate}%`}
              >
                {rateDelta === 0
                  ? "与上期持平"
                  : `${rateDelta > 0 ? "▲" : "▼"} ${formatDelta(Math.abs(rateDelta))}% 较上期`}
              </span>
            ) : null}
          </div>
          <div className="statistics-overview__metrics">
            <div className="statistics-metric is-primary">
              <span>已完成</span>
              <p><strong>{statistics.summary.completed}</strong><small>项</small></p>
              <MetricDelta label={statistics.summary.completed} previous={comparablePrevious?.completed ?? null} />
            </div>
            <div className="statistics-metric">
              <span>未完成</span>
              <p><strong>{statistics.summary.pending}</strong><small>项</small></p>
              <MetricDelta fewerIsBetter label={statistics.summary.pending} previous={comparablePrevious?.pending ?? null} />
            </div>
            <div className="statistics-metric">
              <span>总任务</span>
              <p><strong>{statistics.summary.total}</strong><small>项</small></p>
              <MetricDelta label={statistics.summary.total} previous={comparablePrevious?.total ?? null} />
            </div>
          </div>
        </section>

        <section className="statistics-section">
          <header className="statistics-section__header">
            <div>
              <h2>完成趋势</h2>
              <p>比较每天或每个周期的已完成与未完成任务。</p>
            </div>
            <div className="statistics-legend" aria-label="图表图例">
              <span><i className="is-completed" />已完成</span>
              <span><i />未完成</span>
            </div>
          </header>
          <div className="statistics-panel statistics-trend-panel">
            {statistics.summary.total ? (
              <div
                aria-label={`${statistics.range.label}每日任务完成趋势`}
                className={`statistics-chart is-${scope}`}
                role="img"
                style={{ "--chart-columns": statistics.trend.length }}
              >
                {statistics.trend.map((bucket) => {
                  const height = bucket.total
                    ? Math.max(8, Math.round((bucket.total / maximumTrendTotal) * 100))
                    : 0;
                  const completedShare = bucket.total
                    ? Math.round((bucket.completed / bucket.total) * 100)
                    : 0;
                  const isToday = bucket.key === todayKey;
                  return (
                    <div
                      aria-label={`${bucket.label}：已完成 ${bucket.completed} 项，未完成 ${bucket.pending} 项`}
                      className={`statistics-chart__column${isToday ? " is-today" : ""}`}
                      key={bucket.key}
                    >
                      <div className="statistics-chart__bar">
                        <div className="statistics-chart__bubble">
                          {bucket.label} · 完成 {bucket.completed} · 未完成 {bucket.pending}
                        </div>
                        {bucket.total ? (
                          <div className="statistics-chart__stack" style={{ height: `${height}%` }}>
                            {bucket.pending ? (
                              <span
                                className="is-pending"
                                style={{ height: `${100 - completedShare}%` }}
                              />
                            ) : null}
                            {bucket.completed ? (
                              <span
                                className="is-completed"
                                style={{ height: `${completedShare}%` }}
                              />
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                      <span className={`statistics-chart__label${isToday ? " is-today" : ""}`}>
                        {isToday && scope === "week" ? "今天" : bucket.shortLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="statistics-empty">这个时间范围还没有可统计的每日任务。</p>
            )}
          </div>
        </section>

        <section className="statistics-section">
          <header className="statistics-section__header">
            <div>
              <h2>类别完成次数</h2>
              <p>按完成次数排序，仅显示至少完成过一次的类别。</p>
            </div>
          </header>
          <div className="statistics-panel statistics-category-panel">
            {statistics.categories.length ? statistics.categories.map((category, index) => (
              <div
                className={`statistics-category-row${index === 0 ? " is-leading" : ""}`}
                key={category.categoryId}
              >
                <span
                  aria-hidden="true"
                  className={`statistics-category-row__rank${index < 3 ? ` is-rank-${index + 1}` : ""}`}
                >
                  {index + 1}
                </span>
                <strong>{category.name}</strong>
                <div
                  aria-label={`${category.name}完成 ${category.completed} 次，共 ${category.total} 项`}
                  aria-valuemax={maximumCategoryCompleted}
                  aria-valuemin="0"
                  aria-valuenow={category.completed}
                  className="statistics-category-row__track"
                  role="meter"
                >
                  <span
                    style={{
                      width: `${Math.max(
                        6,
                        Math.round((category.completed / maximumCategoryCompleted) * 100),
                      )}%`,
                    }}
                  />
                </div>
                <p>
                  <strong>{category.completed}<small>次</small></strong>
                  <span>{category.completed}/{category.total} · {category.completionRate}%</span>
                </p>
              </div>
            )) : (
              <p className="statistics-empty">这个时间范围还没有完成的分类任务。</p>
            )}
          </div>
        </section>
      </div>
    </section>
  );
}
