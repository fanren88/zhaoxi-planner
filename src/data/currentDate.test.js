import assert from "node:assert/strict";
import test from "node:test";
import {
  getLocalDateKey,
  millisecondsUntilNextLocalDay,
} from "./currentDate.js";

test("builds a local date key across month and year boundaries", () => {
  assert.equal(getLocalDateKey(new Date(2026, 6, 29, 12)), "2026-07-29");
  assert.equal(getLocalDateKey(new Date(2027, 0, 1, 0)), "2027-01-01");
});

test("schedules the refresh immediately after the next local midnight", () => {
  const now = new Date(2026, 6, 29, 23, 59, 59, 500);
  assert.equal(millisecondsUntilNextLocalDay(now), 750);
});
