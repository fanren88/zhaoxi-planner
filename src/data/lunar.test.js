import assert from "node:assert/strict";
import test from "node:test";

import { getLunarInfo, getLunarLabel } from "./lunar.js";
import { LUNAR_MONTHS, LUNAR_TOTAL_DAYS } from "./lunarTables.js";

function makeDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// 参考值由 lunar_python 4.1.3 生成（1900–2100 全量数据经 borax 交叉验证，
// 2089/2097 两处分歧已按香港天文台历表裁决）。
const REFERENCE_DATES = [
  ["1900-01-31", 1900, 1, 1, false],
  ["1900-09-23", 1900, 8, 30, false],
  ["1900-09-24", 1900, 8, 1, true],
  ["2024-02-10", 2024, 1, 1, false],
  ["2025-01-28", 2024, 12, 29, false],
  ["2025-01-29", 2025, 1, 1, false],
  ["2025-07-24", 2025, 6, 30, false],
  ["2025-07-25", 2025, 6, 1, true],
  ["2025-07-26", 2025, 6, 2, true],
  ["2025-08-22", 2025, 6, 29, true],
  ["2026-02-04", 2025, 12, 17, false],
  ["2026-02-16", 2025, 12, 29, false],
  ["2026-02-17", 2026, 1, 1, false],
  ["2026-04-05", 2026, 2, 18, false],
  ["2026-11-05", 2026, 9, 27, false],
  ["2033-12-21", 2033, 11, 30, false],
  ["2033-12-22", 2033, 11, 1, true],
  ["2034-01-19", 2033, 11, 29, true],
  ["2034-01-20", 2033, 12, 1, false],
  ["2089-09-03", 2089, 7, 29, false],
  ["2089-09-04", 2089, 8, 1, false],
  ["2089-09-05", 2089, 8, 2, false],
  ["2097-08-06", 2097, 6, 29, false],
  ["2097-08-07", 2097, 7, 1, false],
  ["2097-08-08", 2097, 7, 2, false],
  ["2100-12-31", 2100, 12, 1, false],
  ["2101-01-27", 2100, 12, 28, false],
  ["2101-01-28", 2100, 12, 29, false],
  // 1900–2100 均匀抽样（每 977 天）
  ["1902-10-05", 1902, 9, 4, false],
  ["1905-06-08", 1905, 5, 6, false],
  ["1908-02-10", 1908, 1, 9, false],
  ["1913-06-17", 1913, 5, 13, false],
  ["1916-02-19", 1916, 1, 17, false],
  ["1921-06-26", 1921, 5, 21, false],
  ["1926-11-01", 1926, 9, 26, false],
  ["1932-03-08", 1932, 2, 2, false],
  ["1937-07-14", 1937, 6, 7, false],
  ["1942-11-19", 1942, 10, 12, false],
  ["1948-03-26", 1948, 2, 16, false],
  ["1953-08-01", 1953, 6, 22, false],
  ["1958-12-07", 1958, 10, 27, false],
  ["1964-04-13", 1964, 3, 2, false],
  ["1969-08-19", 1969, 7, 7, false],
  ["1974-12-25", 1974, 11, 12, false],
  ["1980-05-01", 1980, 3, 17, false],
  ["1985-09-06", 1985, 7, 22, false],
  ["1991-01-12", 1990, 11, 27, false],
  ["1996-05-19", 1996, 4, 3, false],
  ["2001-09-24", 2001, 8, 8, false],
  ["2007-01-30", 2006, 12, 12, false],
  ["2012-06-06", 2012, 4, 17, true],
  ["2017-10-12", 2017, 8, 23, false],
  ["2020-06-15", 2020, 4, 24, true],
  ["2025-10-21", 2025, 9, 1, false],
  ["2028-06-24", 2028, 5, 2, true],
  ["2033-10-30", 2033, 10, 8, false],
  ["2039-03-07", 2039, 2, 13, false],
  ["2044-07-12", 2044, 6, 18, false],
  ["2052-07-21", 2052, 6, 25, false],
  ["2057-11-26", 2057, 11, 1, false],
  ["2063-04-03", 2063, 3, 5, false],
  ["2068-08-08", 2068, 7, 11, false],
  ["2076-08-17", 2076, 7, 18, false],
  ["2084-08-26", 2084, 7, 25, false],
  ["2090-01-01", 2089, 12, 1, false],
  ["2095-05-09", 2095, 4, 6, false],
  ["2098-01-10", 2097, 12, 9, false],
  ["2100-09-14", 2100, 8, 11, false],
];

test("getLunarInfo matches reference conversions", () => {
  for (const [iso, year, month, day, isLeap] of REFERENCE_DATES) {
    const info = getLunarInfo(makeDate(iso));
    assert.ok(info, `${iso} 应在支持范围内`);
    assert.deepEqual(
      { year: info.year, month: info.month, day: info.day, isLeap: info.isLeap },
      { year, month, day, isLeap },
      `${iso} 转换错误`,
    );
  }
});

test("dates outside 1900-01-31..2101-01-28 return null", () => {
  assert.equal(getLunarInfo(makeDate("1899-12-31")), null);
  assert.equal(getLunarInfo(makeDate("1900-01-30")), null);
  assert.ok(getLunarInfo(makeDate("2101-01-28")), "范围最后一天应有效");
  assert.equal(getLunarInfo(makeDate("2101-01-29")), null);
  assert.equal(getLunarInfo(makeDate("2200-06-01")), null);
});

test("whole range walk stays consistent with month tables", () => {
  // 从正月初一起逐日推进：日序连续递增、月长与数据表一致
  let cursor = makeDate("1900-01-31");
  let expected = { year: 1900, month: 1, day: 1, isLeap: false };
  let monthIndex = 0; // 当年内的月序（含闰月）
  let yearRow = 0;
  for (let i = 0; i < LUNAR_TOTAL_DAYS; i += 1) {
    const info = getLunarInfo(cursor);
    assert.ok(info, `${cursor.toISOString()} 第 ${i} 天应有农历信息`);
    assert.deepEqual(
      { year: info.year, month: info.month, day: info.day, isLeap: info.isLeap },
      expected,
      `第 ${i} 天（${cursor.getFullYear()}-${cursor.getMonth() + 1}-${cursor.getDate()}）不一致`,
    );
    const row = LUNAR_MONTHS[yearRow];
    if (expected.day < row[monthIndex + 1]) {
      expected.day += 1;
    } else {
      // 进入下一月
      expected.day = 1;
      if (monthIndex + 1 < row.length - 1) {
        monthIndex += 1;
      } else {
        yearRow += 1;
        monthIndex = 0;
        expected.year += 1;
      }
      // 走完最后一月会越过表尾，此时循环即止，不再读表
      const leap = yearRow < LUNAR_MONTHS.length ? LUNAR_MONTHS[yearRow][0] : 0;
      const ordinal = monthIndex; // 0 起
      if (leap > 0 && ordinal === leap) {
        expected.month = leap;
        expected.isLeap = true;
      } else if (leap > 0 && ordinal > leap) {
        expected.month = ordinal;
        expected.isLeap = false;
      } else {
        expected.month = ordinal + 1;
        expected.isLeap = false;
      }
    }
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
  }
  // 走完总天数后恰好越界
  assert.equal(getLunarInfo(cursor), null);
});

test("getLunarLabel prioritizes festival, term, month name, day name", () => {
  const cases = [
    ["2026-02-17", "春节", "festival"],
    ["2026-02-16", "除夕", "festival"], // 2026 年春节前一日（腊月廿九）
    ["2025-01-28", "除夕", "festival"], // 2025 年无年三十
    ["2026-02-04", "立春", "term"],
    ["2026-04-05", "清明", "term"],
    ["2025-04-04", "清明", "term"],
    ["2033-12-21", "冬至", "term"],
    ["2025-10-21", "九月", "month"], // 九月初一
    ["1900-09-24", "闰八月", "month"], // 闰八月初一
    ["2026-11-05", "廿七", "day"],
    ["2026-04-04", "十七", "day"], // 二月十七，非节气
  ];
  for (const [iso, text, kind] of cases) {
    const label = getLunarLabel(makeDate(iso));
    assert.ok(label, `${iso} 应有标签`);
    assert.deepEqual({ text: label.text, kind: label.kind }, { text, kind }, `${iso} 标签错误`);
  }
});

test("leap month first day shows leap month name", () => {
  // 2025 闰六月初一：非节非气，应显示“闰六月”
  const label = getLunarLabel(makeDate("2025-07-25"));
  assert.deepEqual({ text: label.text, kind: label.kind }, { text: "闰六月", kind: "month" });
});

test("out-of-range dates have no label", () => {
  assert.equal(getLunarLabel(makeDate("1899-06-01")), null);
  assert.equal(getLunarLabel(makeDate("2101-06-01")), null);
});

test("lunar tables cover exactly 201 lunar years", () => {
  assert.equal(LUNAR_MONTHS.length, 201);
  let total = 0;
  for (const row of LUNAR_MONTHS) {
    const leap = row[0];
    assert.equal(row.length - 1, leap > 0 ? 13 : 12, `${row[0]} 月数与闰月标记不符`);
    for (let k = 1; k < row.length; k += 1) {
      assert.ok(row[k] === 29 || row[k] === 30, "月长只能是 29 或 30");
      total += row[k];
    }
  }
  assert.equal(total, LUNAR_TOTAL_DAYS);
});
