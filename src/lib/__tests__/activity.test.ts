import { describe, expect, it } from "vitest";
import type { Habit, HabitLog } from "../habits/types";
import type { Task } from "../../types";
import { buildActivityMap, getActivityStreak, getLevel } from "../activity";

const habit: Habit = {
  id: "habit-1",
  user_id: "user-1",
  name: "Membaca",
  description: "",
  kind: "check",
  target_value: null,
  min_value: null,
  target_time: null,
  days_of_week: [0, 1, 2, 3, 4, 5, 6],
  start_date: "2026-01-01",
  archived_at: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

function task(overrides: Partial<Task>): Task {
  return {
    id: "task-1",
    title: "Selesai",
    notes: "",
    dueDate: "",
    category: "Personal",
    priority: "medium",
    completed: true,
    subtasks: [],
    createdAt: 0,
    ...overrides,
  };
}

function log(date: string, overrides: Partial<HabitLog> = {}): HabitLog {
  return {
    user_id: "user-1",
    habit_id: habit.id,
    log_date: date,
    value: null,
    time_of_day: null,
    created_at: `${date}T12:00:00.000Z`,
    updated_at: `${date}T12:00:00.000Z`,
    ...overrides,
  };
}

describe("buildActivityMap", () => {
  it("uses the local date of completedAt rather than dueDate", () => {
    const completedAt = new Date(2026, 2, 1, 23, 45).getTime();
    const expectedDate = [
      new Date(completedAt).getFullYear(),
      String(new Date(completedAt).getMonth() + 1).padStart(2, "0"),
      String(new Date(completedAt).getDate()).padStart(2, "0"),
    ].join("-");

    const result = buildActivityMap({
      tasks: [task({ completedAt, dueDate: "2026-02-28" })],
      habitLogs: [],
      habits: [],
      diaryDates: [],
      mode: "all",
    });

    expect(result[expectedDate]?.tasks).toBe(1);
    expect(result["2026-02-28"]).toBeUndefined();
  });

  it("uses dueDate for completed legacy tasks and ignores incomplete tasks", () => {
    const result = buildActivityMap({
      tasks: [
        task({ id: "legacy", dueDate: "2026-03-01" }),
        task({ id: "active", completed: false, dueDate: "2026-03-01" }),
        task({ id: "undated", dueDate: "" }),
      ],
      habitLogs: [],
      habits: [],
      diaryDates: [],
      mode: "all",
    });

    expect(result["2026-03-01"]?.tasks).toBe(1);
    expect(Object.keys(result)).toEqual(["2026-03-01"]);
  });

  it("counts completed and minimum habit logs and supports source filters", () => {
    const countHabit: Habit = {
      ...habit,
      id: "habit-count",
      kind: "count",
      target_value: 10,
      min_value: 2,
    };
    const logs = [
      log("2026-03-01"),
      log("2026-03-02", {
        habit_id: countHabit.id,
        value: 2,
      }),
    ];
    const tasks = [task({ completedAt: new Date(2026, 2, 1, 12).getTime() })];
    const all = buildActivityMap({
      tasks,
      habitLogs: logs,
      habits: [habit, countHabit],
      diaryDates: [],
      mode: "all",
    });

    expect(all["2026-03-01"]).toEqual({ tasks: 1, habits: 1, diary: 0 });
    expect(all["2026-03-02"]?.habits).toBe(1);
    expect(
      buildActivityMap({
        tasks,
        habitLogs: logs,
        habits: [habit, countHabit],
        diaryDates: [],
        mode: "tasks",
      })["2026-03-01"]
    ).toEqual({ tasks: 1, habits: 0, diary: 0 });
    expect(
      buildActivityMap({
        tasks,
        habitLogs: logs,
        habits: [habit, countHabit],
        diaryDates: [],
        mode: "habits",
      })["2026-03-01"]
    ).toEqual({ tasks: 0, habits: 1, diary: 0 });
  });

  it("counts meaningful Diary dates once and supports the Diary-only filter", () => {
    const inputs = {
      tasks: [task({ dueDate: "2026-03-01" })],
      habitLogs: [],
      habits: [],
      diaryDates: ["2026-03-01", "2026-03-01", "2026-03-02"],
    };
    const all = buildActivityMap({ ...inputs, mode: "all" });
    expect(all["2026-03-01"]).toEqual({
      tasks: 1,
      habits: 0,
      diary: 1,
    });
    expect(all["2026-03-02"]?.diary).toBe(1);
    expect(
      buildActivityMap({ ...inputs, mode: "diary" })["2026-03-01"]
    ).toEqual({ tasks: 0, habits: 0, diary: 1 });
  });
});

describe("getActivityStreak", () => {
  it("continues across month boundaries", () => {
    expect(
      getActivityStreak(
        {
          "2026-02-27": { tasks: 1, habits: 0, diary: 0 },
          "2026-02-28": { tasks: 0, habits: 1, diary: 0 },
          "2026-03-01": { tasks: 1, habits: 0, diary: 0 },
        },
        "2026-03-01"
      )
    ).toBe(3);
  });

  it("does not break the streak when today is empty", () => {
    expect(
      getActivityStreak(
        {
          "2026-02-28": { tasks: 1, habits: 0, diary: 0 },
          "2026-03-01": { tasks: 0, habits: 0, diary: 0 },
        },
        "2026-03-01"
      )
    ).toBe(1);
  });

  it("includes Diary entries in cross-day streaks", () => {
    expect(
      getActivityStreak(
        {
          "2026-12-30": { tasks: 0, habits: 0, diary: 1 },
          "2026-12-31": { tasks: 1, habits: 0, diary: 0 },
          "2027-01-01": { tasks: 0, habits: 0, diary: 1 },
        },
        "2027-01-01"
      )
    ).toBe(3);
  });
});

describe("getLevel", () => {
  it.each([
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 2],
    [4, 3],
    [5, 3],
    [6, 4],
  ] as const)("maps %i activities to level %i", (count, level) => {
    expect(getLevel(count)).toBe(level);
  });
});
