import assert from "node:assert/strict";
import test from "node:test";
import { formatDay, formatDayLabel, parseKey, toKey } from "./dates.js";

test("toKey and parseKey round-trip a date", () => {
  const date = new Date(2026, 8, 1);
  assert.equal(toKey(date), "2026-09-01");
  const parsed = parseKey("2026-09-01");
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 8);
  assert.equal(parsed.getDate(), 1);
});

test("formatDay labels use Chinese weekday names", () => {
  const label = formatDay(new Date(2026, 8, 1));
  assert.equal(label.date, "9月1日");
  assert.equal(label.weekday, "星期二");
  assert.equal(formatDayLabel("2026-09-01"), "9月1日 星期二");
});
