import { formatLocalDateString, getLocalDateString } from "./date";
import { getHabitDayStatus } from "./habits/streak";
import type { Habit, HabitLog } from "./habits/types";
import type { Task } from "../types";

export type ActivityMode = "all" | "tasks" | "habits" | "diary";

export type ActivityCount = {
  tasks: number;
  habits: number;
  diary: number;
};

export type ActivityMap = Record<string, ActivityCount>;

export function buildActivityMap({
  tasks,
  habitLogs,
  habits,
  diaryDates,
  mode,
}: {
  tasks: Task[];
  habitLogs: HabitLog[];
  habits: Habit[];
  diaryDates: string[];
  mode: ActivityMode;
}): ActivityMap {
  const activity: ActivityMap = {};
  const getDay = (dateKey: string) =>
    (activity[dateKey] ??= { tasks: 0, habits: 0, diary: 0 });

  if (mode === "all" || mode === "tasks") {
    for (const task of tasks) {
      if (!task.completed) continue;
      const completedDate =
        typeof task.completedAt === "number" &&
        Number.isFinite(task.completedAt)
          ? formatLocalDateString(new Date(task.completedAt))
          : task.dueDate;
      if (completedDate) getDay(completedDate).tasks += 1;
    }
  }

  if (mode === "all" || mode === "habits") {
    const habitsById = new Map(habits.map((habit) => [habit.id, habit]));
    const today = getLocalDateString();
    for (const log of habitLogs) {
      const habit = habitsById.get(log.habit_id);
      if (!habit) continue;
      const status = getHabitDayStatus(habit, log, log.log_date, today);
      if (status === "complete" || status === "minimum") {
        getDay(log.log_date).habits += 1;
      }
    }
  }

  if (mode === "all" || mode === "diary") {
    for (const date of new Set(diaryDates)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) getDay(date).diary = 1;
    }
  }

  return activity;
}

function shiftDate(dateKey: string, amount: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  date.setDate(date.getDate() + amount);
  return formatLocalDateString(date);
}

export function getActivityStreak(map: ActivityMap, today: string): number {
  let dateKey = today;
  if (
    (map[dateKey]?.tasks ?? 0) +
      (map[dateKey]?.habits ?? 0) +
      (map[dateKey]?.diary ?? 0) ===
    0
  ) {
    const previousDate = shiftDate(dateKey, -1);
    if (!previousDate) return 0;
    dateKey = previousDate;
  }

  let streak = 0;
  while (dateKey) {
    const count =
      (map[dateKey]?.tasks ?? 0) +
      (map[dateKey]?.habits ?? 0) +
      (map[dateKey]?.diary ?? 0);
    if (count < 1) break;
    streak += 1;
    const previousDate = shiftDate(dateKey, -1);
    if (!previousDate) break;
    dateKey = previousDate;
  }
  return streak;
}

export function getLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 5) return 3;
  return 4;
}
