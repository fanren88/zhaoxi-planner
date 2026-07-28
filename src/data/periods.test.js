import assert from "node:assert/strict";
import test from "node:test";
import { buildPeriodDefinition, shiftPeriodDate, startOfWeek } from "./periods.js";

test("builds the correct ISO week across a year boundary", () => {
  assert.equal(buildPeriodDefinition("week", new Date(2027, 0, 1)).periodKey, "2026-W53");
  assert.equal(buildPeriodDefinition("week", new Date(2027, 0, 4)).periodKey, "2027-W01");
});

test("uses Monday as the first day of a week", () => {
  const monday = startOfWeek(new Date(2026, 6, 20));
  assert.deepEqual(
    [monday.getFullYear(), monday.getMonth(), monday.getDate()],
    [2026, 6, 20],
  );
});

test("shifts month and year anchors without date overflow", () => {
  const nextMonth = shiftPeriodDate("month", new Date(2026, 0, 31), 1);
  assert.deepEqual(
    [nextMonth.getFullYear(), nextMonth.getMonth(), nextMonth.getDate()],
    [2026, 1, 1],
  );
  assert.equal(shiftPeriodDate("year", new Date(2026, 6, 20), -1).getFullYear(), 2025);
});
