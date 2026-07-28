const DAY_MS = 24 * 60 * 60 * 1000;

function atNoon(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
}

export function startOfWeek(date) {
  const start = atNoon(date);
  const mondayOffset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - mondayOffset);
  return start;
}

function isoWeekParts(date) {
  const thursday = startOfWeek(date);
  thursday.setDate(thursday.getDate() + 3);
  const isoYear = thursday.getFullYear();
  const firstThursday = startOfWeek(new Date(isoYear, 0, 4, 12));
  firstThursday.setDate(firstThursday.getDate() + 3);
  const week = 1 + Math.round((thursday - firstThursday) / (7 * DAY_MS));
  return { isoYear, week };
}

function formatWeekPlanRange(start, end) {
  if (start.getFullYear() !== end.getFullYear()) {
    return `${start.getFullYear()}年${start.getMonth() + 1}月${start.getDate()}日 — ${end.getFullYear()}年${end.getMonth() + 1}月${end.getDate()}日`;
  }
  if (start.getMonth() !== end.getMonth()) {
    return `${start.getMonth() + 1}月${start.getDate()}日 — ${end.getMonth() + 1}月${end.getDate()}日`;
  }
  return `${start.getMonth() + 1}月${start.getDate()}日 — ${end.getDate()}日`;
}

export function buildPeriodDefinition(periodType, anchorDate) {
  const date = atNoon(anchorDate);

  if (periodType === "week") {
    const start = startOfWeek(date);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const { isoYear, week } = isoWeekParts(date);
    return {
      periodKey: `${isoYear}-W${String(week).padStart(2, "0")}`,
      title: `第 ${week} 周`,
      range: formatWeekPlanRange(start, end),
      note: "",
      tasks: [],
    };
  }

  if (periodType === "month") {
    return {
      periodKey: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      title: `${date.getFullYear()}年${date.getMonth() + 1}月`,
      range: "本月计划",
      note: "",
      tasks: [],
    };
  }

  return {
    periodKey: String(date.getFullYear()),
    title: `${date.getFullYear()}年`,
    range: "年度计划",
    note: "",
    tasks: [],
  };
}

export function shiftPeriodDate(periodType, anchorDate, delta) {
  const date = atNoon(anchorDate);
  if (periodType === "week") {
    date.setDate(date.getDate() + delta * 7);
    return date;
  }
  if (periodType === "month") {
    return new Date(date.getFullYear(), date.getMonth() + delta, 1, 12);
  }
  return new Date(date.getFullYear() + delta, 0, 1, 12);
}

export function currentPeriodLabel(periodType) {
  return { week: "本周", month: "本月", year: "今年" }[periodType];
}
