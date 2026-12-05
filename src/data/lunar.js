// 农历转换与展示标签。数据表见 lunarTables.js（1900–2100，已交叉验证）。
import { LUNAR_EPOCH, LUNAR_MONTHS, LUNAR_TOTAL_DAYS, SOLAR_TERMS, TERM_NAMES } from "./lunarTables.js";

const MONTH_NAMES = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"];
const DAY_NAMES = [
  "初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十",
  "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十",
  "廿一", "廿二", "廿三", "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十",
];
const LUNAR_FESTIVALS = {
  "1-1": "春节",
  "1-15": "元宵",
  "2-2": "龙抬头",
  "5-5": "端午",
  "7-7": "七夕",
  "7-15": "中元",
  "8-15": "中秋",
  "9-9": "重阳",
  "12-8": "腊八",
};

const DAY_MS = 86400000;
const EPOCH_DAYS = Date.UTC(LUNAR_EPOCH.year, LUNAR_EPOCH.month - 1, LUNAR_EPOCH.day) / DAY_MS;

// 各农历年的起始偏移天数，首次使用时构建
let yearOffsets = null;
function getYearOffsets() {
  if (yearOffsets) return yearOffsets;
  yearOffsets = [0];
  for (let i = 0; i < LUNAR_MONTHS.length; i += 1) {
    const row = LUNAR_MONTHS[i];
    let days = 0;
    for (let k = 1; k < row.length; k += 1) days += row[k];
    yearOffsets.push(yearOffsets[i] + days);
  }
  return yearOffsets;
}

// 公历 Date → 农历信息；超出 1900-01-31 至 2101-01-28 范围返回 null
export function getLunarInfo(date) {
  const offsets = getYearOffsets();
  const days = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS - EPOCH_DAYS;
  if (days < 0 || days >= LUNAR_TOTAL_DAYS) return null;
  // 二分定位农历年
  let low = 0;
  let high = LUNAR_MONTHS.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (offsets[mid] <= days) low = mid;
    else high = mid - 1;
  }
  let rest = days - offsets[low];
  const row = LUNAR_MONTHS[low];
  let ordinal = 0; // 0 起，含闰月的月序
  while (rest >= row[ordinal + 1]) {
    rest -= row[ordinal + 1];
    ordinal += 1;
  }
  const leapMonth = row[0];
  let month = ordinal + 1;
  let isLeap = false;
  if (leapMonth > 0 && ordinal >= leapMonth) {
    if (ordinal === leapMonth) {
      month = leapMonth;
      isLeap = true;
    } else {
      month = ordinal;
    }
  }
  const day = rest + 1;
  return {
    year: 1900 + low,
    month,
    day,
    isLeap,
    monthName: MONTH_NAMES[month - 1],
    dayName: DAY_NAMES[day - 1],
  };
}

function findSolarTerm(date) {
  const row = SOLAR_TERMS[date.getFullYear() - 1900];
  if (!row) return null;
  const monthDay = (date.getMonth() + 1) * 100 + date.getDate();
  for (let i = 0; i < row.length; i += 1) {
    if (row[i] === monthDay) return TERM_NAMES[i];
  }
  return null;
}

const labelCache = new Map();

// 日历格标签：节日 > 节气 > 月名（初一）> 日名；范围外返回 null
export function getLunarLabel(date) {
  const cacheKey = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  if (labelCache.has(cacheKey)) return labelCache.get(cacheKey);
  const info = getLunarInfo(date);
  let label = null;
  if (info) {
    if (!info.isLeap) {
      const festival = LUNAR_FESTIVALS[`${info.month}-${info.day}`];
      if (festival) label = { text: festival, kind: "festival" };
    }
    if (!label) {
      // 次日是正月初一 → 今天是除夕
      const nextDay = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
      const next = getLunarInfo(nextDay);
      if (next && next.month === 1 && next.day === 1 && !next.isLeap) {
        label = { text: "除夕", kind: "festival" };
      }
    }
    if (!label) {
      const term = findSolarTerm(date);
      if (term) label = { text: term, kind: "term" };
    }
    if (!label) {
      label = info.day === 1
        ? { text: info.isLeap ? `闰${info.monthName}` : info.monthName, kind: "month" }
        : { text: info.dayName, kind: "day" };
    }
  }
  labelCache.set(cacheKey, label);
  return label;
}
