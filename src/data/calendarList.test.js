import assert from "node:assert/strict";
import test from "node:test";
import { getCalendarListGroups } from "./calendarList.js";

const tasksByDate = {
  "2026-07-19": [
    { id: "done", title: "读完一章", completed: true, time: "20:00" },
  ],
  "2026-07-28": [
    { id: "untimed", title: "整理资料", completed: false },
    { id: "morning", title: "晨间散步", completed: false, time: "08:30" },
    { id: "completed", title: "回复邮件", completed: true, time: "07:30" },
  ],
  "2026-08-01": [
    { id: "next-month", title: "下月任务", completed: false },
  ],
};

test("calendar list defaults to unfinished tasks in the selected month", () => {
  const groups = getCalendarListGroups({
    monthDate: new Date(2026, 6, 1, 12),
    tasksByDate,
  });

  assert.deepEqual(groups, [
    [
      "2026-07-28",
      [
        { id: "morning", title: "晨间散步", completed: false, time: "08:30" },
        { id: "untimed", title: "整理资料", completed: false },
      ],
    ],
  ]);
});

test("calendar list can include completed tasks without leaving the selected month", () => {
  const groups = getCalendarListGroups({
    filter: "all",
    monthDate: new Date(2026, 6, 1, 12),
    tasksByDate,
  });

  assert.deepEqual(groups.map(([dateKey]) => dateKey), [
    "2026-07-19",
    "2026-07-28",
  ]);
  assert.deepEqual(groups[1][1].map((task) => task.id), [
    "completed",
    "morning",
    "untimed",
  ]);
});
