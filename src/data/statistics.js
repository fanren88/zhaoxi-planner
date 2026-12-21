import { shiftPeriodDate, startOfWeek } from "./periods.js";

export const STATISTICS_SCOPES = ["week", "month", "year", "all"];

const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

function atNoon(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
}

function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatWeekRange(start, end) {
  if (start.getFullYear() !== end.getFullYear()) {
    return `${start.getFullYear()}年${start.getMonth() + 1}月${start.getDate()}日—${end.getFullYear()}年${end.getMonth() + 1}月${end.getDate()}日`;
  }
  if (start.getMonth() !== end.getMonth()) {
    return `${start.getFullYear()}年${start.getMonth() + 1}月${start.getDate()}日—${end.getMonth() + 1}月${end.getDate()}日`;
  }
  return `${start.getFullYear()}年${start.getMonth() + 1}月${start.getDate()}日—${end.getDate()}日`;
}

function normalizeScope(scope) {
  return STATISTICS_SCOPES.includes(scope) ? scope : "month";
}

export function getStatisticsRange(scope, anchor = new Date()) {
  const normalizedScope = normalizeScope(scope);
  const date = atNoon(anchor);

  if (normalizedScope === "all") {
    return {
      scope: normalizedScope,
      startKey: "",
      endKey: "",
      label: "全部记录",
      currentLabel: "全部",
    };
  }

  if (normalizedScope === "week") {
    const start = startOfWeek(date);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return {
      scope: normalizedScope,
      startKey: toDateKey(start),
      endKey: toDateKey(end),
      label: formatWeekRange(start, end),
      currentLabel: "本周",
    };
  }

  if (normalizedScope === "month") {
    const start = new Date(date.getFullYear(), date.getMonth(), 1, 12);
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0, 12);
    return {
      scope: normalizedScope,
      startKey: toDateKey(start),
      endKey: toDateKey(end),
      label: `${date.getFullYear()}年${date.getMonth() + 1}月`,
      currentLabel: "本月",
    };
  }

  return {
    scope: normalizedScope,
    startKey: `${date.getFullYear()}-01-01`,
    endKey: `${date.getFullYear()}-12-31`,
    label: `${date.getFullYear()}年`,
    currentLabel: "今年",
  };
}

function isEligibleDate(dateKey, range, todayKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || dateKey > todayKey) return false;
  if (range.scope === "all") return true;
  return dateKey >= range.startKey && dateKey <= range.endKey;
}

function makeBucket(key, label, shortLabel = label) {
  return {
    key,
    label,
    shortLabel,
    completed: 0,
    pending: 0,
    total: 0,
  };
}

function buildTrendBuckets(range, anchor, eligibleDateKeys) {
  const date = atNoon(anchor);

  if (range.scope === "week") {
    const start = startOfWeek(date);
    return WEEKDAY_LABELS.map((label, index) => {
      const bucketDate = new Date(start);
      bucketDate.setDate(start.getDate() + index);
      return makeBucket(
        toDateKey(bucketDate),
        `周${label}，${bucketDate.getMonth() + 1}月${bucketDate.getDate()}日`,
        label,
      );
    });
  }

  if (range.scope === "month") {
    const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, index) => {
      const day = index + 1;
      const bucketDate = new Date(date.getFullYear(), date.getMonth(), day, 12);
      const showLabel = day === 1 || day % 5 === 0 || day === daysInMonth;
      return makeBucket(
        toDateKey(bucketDate),
        `${date.getMonth() + 1}月${day}日`,
        showLabel ? String(day) : "",
      );
    });
  }

  if (range.scope === "year") {
    return Array.from({ length: 12 }, (_, monthIndex) => makeBucket(
      `${date.getFullYear()}-${String(monthIndex + 1).padStart(2, "0")}`,
      `${monthIndex + 1}月`,
      String(monthIndex + 1),
    ));
  }

  return [...new Set(eligibleDateKeys.map((dateKey) => dateKey.slice(0, 4)))]
    .sort()
    .map((year) => makeBucket(year, `${year}年`, year));
}

function getBucketKey(scope, dateKey) {
  if (scope === "year") return dateKey.slice(0, 7);
  if (scope === "all") return dateKey.slice(0, 4);
  return dateKey;
}

export function getTaskStatistics({
  anchor = new Date(),
  categories = [],
  scope = "month",
  tasksByDate = {},
  today = new Date(),
}) {
  const range = getStatisticsRange(scope, anchor);
  const todayKey = toDateKey(atNoon(today));
  const eligibleEntries = Object.entries(tasksByDate)
    .filter(([dateKey]) => isEligibleDate(dateKey, range, todayKey))
    .sort(([left], [right]) => left.localeCompare(right));
  // The previous period feeds the “较上期” deltas shown next to each metric.
  const previousRange = range.scope === "all"
    ? null
    : getStatisticsRange(scope, shiftPeriodDate(scope, atNoon(anchor), -1));
  const previousEntries = previousRange
    ? Object.entries(tasksByDate)
        .filter(([dateKey]) => isEligibleDate(dateKey, previousRange, todayKey))
    : [];
  const previousSummary = summarizeEntries(previousEntries);
  const trend = buildTrendBuckets(
    range,
    anchor,
    eligibleEntries.map(([dateKey]) => dateKey),
  );
  const trendByKey = new Map(trend.map((bucket) => [bucket.key, bucket]));
  const categoryCounts = new Map();
  let completed = 0;
  let pending = 0;

  for (const [dateKey, tasks] of eligibleEntries) {
    for (const task of Array.isArray(tasks) ? tasks : []) {
      const isCompleted = task?.completed === true;
      if (isCompleted) completed += 1;
      else pending += 1;

      const bucket = trendByKey.get(getBucketKey(range.scope, dateKey));
      if (bucket) {
        bucket.total += 1;
        if (isCompleted) bucket.completed += 1;
        else bucket.pending += 1;
      }

      if (task?.categoryId) {
        const current = categoryCounts.get(task.categoryId) || { completed: 0, total: 0 };
        current.total += 1;
        if (isCompleted) current.completed += 1;
        categoryCounts.set(task.categoryId, current);
      }
    }
  }

  const total = completed + pending;
  if (range.scope === "month") {
    for (const bucket of trend) {
      if (bucket.total > 0 && !bucket.shortLabel) {
        bucket.shortLabel = String(Number(bucket.key.slice(-2)));
      }
    }
  }
  const categoryStats = categories
    .map((category, categoryOrder) => {
      const counts = categoryCounts.get(category.id) || { completed: 0, total: 0 };
      return {
        categoryId: category.id,
        name: category.name,
        completed: counts.completed,
        total: counts.total,
        completionRate: counts.total
          ? Math.round((counts.completed / counts.total) * 100)
          : 0,
        categoryOrder,
      };
    })
    .filter((category) => category.completed > 0)
    .sort((left, right) => (
      right.completed - left.completed || left.categoryOrder - right.categoryOrder
    ))
    .map(({ categoryOrder: _categoryOrder, ...category }) => category);

  return {
    range,
    summary: {
      completed,
      pending,
      total,
      completionRate: total ? Math.round((completed / total) * 100) : 0,
    },
    previous: previousSummary,
    trend,
    categories: categoryStats,
  };
}

function summarizeEntries(entries) {
  let completed = 0;
  let pending = 0;
  for (const [, tasks] of entries) {
    for (const task of Array.isArray(tasks) ? tasks : []) {
      if (task?.completed === true) completed += 1;
      else pending += 1;
    }
  }
  const total = completed + pending;
  return {
    completed,
    pending,
    total,
    completionRate: total ? Math.round((completed / total) * 100) : 0,
  };
}
