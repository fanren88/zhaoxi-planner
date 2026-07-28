import assert from "node:assert/strict";
import test from "node:test";
import {
  changeLongTermGoalStatus,
  createLongTermGoal,
  normalizeLongTermGoals,
  reorderLongTermGoals,
} from "./goals.js";

test("creates a long-term goal without requiring a deadline", () => {
  const goal = createLongTermGoal(
    "出版一本书",
    "goal-1",
    "2026-07-26T08:00:00.000Z",
  );

  assert.deepEqual(goal, {
    id: "goal-1",
    title: "出版一本书",
    status: "active",
    createdAt: "2026-07-26T08:00:00.000Z",
    updatedAt: "2026-07-26T08:00:00.000Z",
  });
  assert.equal("deadline" in goal, false);
});

test("normalizes invalid status values to active", () => {
  const goals = normalizeLongTermGoals([
    { id: "goal-1", title: "长期目标", status: "unknown" },
  ]);

  assert.equal(goals[0].status, "active");
});

test("toggles achieved state with a completion timestamp", () => {
  const goals = [{
    id: "goal-1",
    title: "长期目标",
    note: "",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }];
  const achieved = changeLongTermGoalStatus(
    goals,
    "goal-1",
    "achieved",
    "2026-07-26T08:00:00.000Z",
  );
  const reopened = changeLongTermGoalStatus(
    achieved,
    "goal-1",
    "active",
    "2026-07-27T08:00:00.000Z",
  );

  assert.equal(achieved[0].achievedAt, "2026-07-26T08:00:00.000Z");
  assert.equal("achievedAt" in reopened[0], false);
});

test("reorders goals without changing their contents", () => {
  const goals = [
    { id: "a", title: "A" },
    { id: "b", title: "B" },
    { id: "c", title: "C" },
  ];

  assert.deepEqual(
    reorderLongTermGoals(goals, "c", "a").map((goal) => goal.id),
    ["c", "a", "b"],
  );
});
