import { describe, expect, it } from "vitest";
import { getHabitDayStatus, getHabitStats } from "../streak";
import type { Habit, HabitLog } from "../types";

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "habit-1",
    user_id: "user-1",
    name: "Habit",
    description: "",
    kind: "check",
    target_value: null,
    min_value: null,
    target_time: null,
    days_of_week: [0, 1, 2, 3, 4, 5, 6],
    start_date: "2026-01-01",
    archived_at: null,
    created_at: "2026-01-01T00:00:00",
    updated_at: "2026-01-01T00:00:00",
    ...overrides,
  };
}

function makeLog(
  log_date: string,
  overrides: Partial<HabitLog> = {}
): HabitLog {
  return {
    user_id: "user-1",
    habit_id: "habit-1",
    log_date,
    value: null,
    time_of_day: null,
    created_at: `${log_date}T12:00:00`,
    updated_at: `${log_date}T12:00:00`,
    ...overrides,
  };
}

describe("habit day status", () => {
  it("ignores unscheduled days when building a streak", () => {
    const habit = makeHabit({ days_of_week: [1, 3, 5] });
    const logs = [
      makeLog("2026-03-02"),
      makeLog("2026-03-04"),
      makeLog("2026-03-06"),
    ];

    expect(getHabitStats(habit, logs, "2026-03-08").currentStreak).toBe(3);
  });

  it("keeps an unlogged current day pending without breaking the streak", () => {
    const habit = makeHabit({ days_of_week: [1, 2] });
    const logs = [makeLog("2026-03-02")];

    expect(getHabitDayStatus(habit, undefined, "2026-03-03", "2026-03-03")).toBe(
      "pending"
    );
    expect(getHabitStats(habit, logs, "2026-03-03").currentStreak).toBe(1);
  });

  it("uses min_value to preserve a count streak below target", () => {
    const habit = makeHabit({
      kind: "count",
      target_value: 10,
      min_value: 4,
    });

    expect(
      getHabitDayStatus(
        habit,
        makeLog("2026-03-01", { value: 4 }),
        "2026-03-01",
        "2026-03-02"
      )
    ).toBe("minimum");
    expect(
      getHabitDayStatus(
        habit,
        makeLog("2026-03-01", { value: 3 }),
        "2026-03-01",
        "2026-03-02"
      )
    ).toBe("missed");
  });

  it("treats the target time as an inclusive boundary", () => {
    const habit = makeHabit({ kind: "time_of_day", target_time: "07:00:00" });

    expect(
      getHabitDayStatus(
        habit,
        makeLog("2026-03-01", { time_of_day: "07:00:00" }),
        "2026-03-01",
        "2026-03-02"
      )
    ).toBe("complete");
    expect(
      getHabitDayStatus(
        habit,
        makeLog("2026-03-01", { time_of_day: "07:01:00" }),
        "2026-03-01",
        "2026-03-02"
      )
    ).toBe("missed");
    expect(
      getHabitDayStatus(
        habit,
        makeLog("2026-03-01", { time_of_day: "07:00:01" }),
        "2026-03-01",
        "2026-03-02"
      )
    ).toBe("missed");
  });

  it("does not count dates before the habit start date", () => {
    const habit = makeHabit({ start_date: "2026-03-02" });
    const stats = getHabitStats(
      habit,
      [makeLog("2026-03-01"), makeLog("2026-03-02")],
      "2026-03-03"
    );

    expect(getHabitDayStatus(habit, undefined, "2026-03-01", "2026-03-03")).toBe(
      "before_start"
    );
    expect(stats.scheduledDays).toBe(1);
    expect(stats.currentStreak).toBe(1);
  });

  it("handles month and year rollover using calendar dates", () => {
    const habit = makeHabit({ start_date: "2026-12-31" });
    const stats = getHabitStats(
      habit,
      [makeLog("2026-12-31"), makeLog("2027-01-01")],
      "2027-01-02"
    );

    expect(stats.currentStreak).toBe(2);
    expect(stats.longestStreak).toBe(2);
  });

  it("reports longest and current streaks independently", () => {
    const habit = makeHabit({ start_date: "2026-03-01" });
    const logs = [
      makeLog("2026-03-01"),
      makeLog("2026-03-02"),
      makeLog("2026-03-04"),
      makeLog("2026-03-05"),
      makeLog("2026-03-07"),
    ];

    const stats = getHabitStats(habit, logs, "2026-03-08");
    expect(stats.longestStreak).toBe(2);
    expect(stats.currentStreak).toBe(1);
  });
});
