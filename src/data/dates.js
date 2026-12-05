import { offsetDateKey } from "./recurrence.js";

export const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

export const MONTHS = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];

export function toKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseKey(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

export function formatDay(date) {
  const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  return {
    date: `${date.getMonth() + 1}月${date.getDate()}日`,
    weekday: weekdays[date.getDay()],
  };
}

export function formatDayLabel(dateKey) {
  const { date, weekday } = formatDay(parseKey(dateKey));
  return `${date} ${weekday}`;
}


export function periodKeyToDate(period, periodKey) {
  if (period === "week") {
    const match = /^(\d{4})-W(\d{2})$/.exec(periodKey);
    if (!match) return new Date();
    const year = Number(match[1]);
    const week = Number(match[2]);
    const jan4 = new Date(year, 0, 4, 12);
    const jan4MondayOffset = (jan4.getDay() + 6) % 7;
    const week1Monday = new Date(jan4);
    week1Monday.setDate(jan4.getDate() - jan4MondayOffset);
    const target = new Date(week1Monday);
    target.setDate(week1Monday.getDate() + (week - 1) * 7);
    return target;
  }
  if (period === "month") {
    const [year, month] = periodKey.split("-").map(Number);
    return new Date(year, month - 1, 1, 12);
  }
  return new Date(Number(periodKey), 0, 1, 12);
}

export function buildCalendar(monthDate) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const first = new Date(year, month, 1);
  const mondayOffset = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - mondayOffset);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cellCount = mondayOffset + daysInMonth > 35 ? 42 : 35;

  return Array.from({ length: cellCount }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return {
      date,
      key: toKey(date),
      inMonth: date.getMonth() === month,
    };
  });
}

export function buildWeek(selectedDate) {
  const mondayOffset = (selectedDate.getDay() + 6) % 7;
  const monday = new Date(selectedDate);
  monday.setDate(selectedDate.getDate() - mondayOffset);

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return { date, key: toKey(date), inMonth: true };
  });
}

export function formatWeekRange(cells) {
  const start = cells[0].date;
  const end = cells[6].date;
  if (start.getFullYear() !== end.getFullYear()) {
    return `${start.getFullYear()} · ${start.getMonth() + 1}月${start.getDate()}日—${end.getFullYear()} · ${end.getMonth() + 1}月${end.getDate()}日`;
  }
  if (start.getMonth() !== end.getMonth()) {
    return `${start.getFullYear()} · ${start.getMonth() + 1}月${start.getDate()}日—${end.getMonth() + 1}月${end.getDate()}日`;
  }
  return `${start.getFullYear()} · ${start.getMonth() + 1}月${start.getDate()}—${end.getDate()}日`;
}

export function buildMiniMonth(year, monthIndex) {
  const first = new Date(year, monthIndex, 1);
  const mondayOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  return [
    ...Array.from({ length: mondayOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => new Date(year, monthIndex, index + 1)),
  ];
}

export function formatOverdueDateLabel(dateKey, todayKey) {
  const date = parseKey(dateKey);
  const dateLabel = `${date.getMonth() + 1}月${date.getDate()}日`;
  if (dateKey === offsetDateKey(todayKey, -1)) return `昨天 · ${dateLabel}`;
  if (dateKey >= offsetDateKey(todayKey, -7)) return `最近 7 天 · ${dateLabel}`;
  return `更早 · ${dateLabel}`;
}

export function formatTargetDateLabel(dateKey, todayKey) {
  if (dateKey === todayKey) return "今天";
  if (dateKey === offsetDateKey(todayKey, 1)) return "明天";
  const date = parseKey(dateKey);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}
