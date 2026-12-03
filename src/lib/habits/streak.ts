import { formatLocalDateString, getLocalDateString } from "../date";
import type {
  Habit,
  HabitDayStatus,
  HabitLog,
  HabitStats,
} from "./types";

function parseLocalDate(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : null;
}

function shiftDate(dateKey: string, amount: number): string {
  const date = parseLocalDate(dateKey);
  if (!date) return dateKey;
  date.setDate(date.getDate() + amount);
  return formatLocalDateString(date);
}

function timeKey(value: string): string {
  return value.slice(0, 8).padEnd(8, ":00");
}

export function isHabitScheduled(habit: Habit, dateKey: string): boolean {
  const date = parseLocalDate(dateKey);
  return Boolean(
    date &&
      dateKey >= habit.start_date &&
      habit.days_of_week.includes(date.getDay())
  );
}

export function getHabitDayStatus(
  habit: Habit,
  log: HabitLog | undefined,
  dateKey: string,
  today: string = getLocalDateString()
): HabitDayStatus {
  if (dateKey < habit.start_date) return "before_start";
  if (!isHabitScheduled(habit, dateKey)) return "off";
  if (!log) return dateKey >= today ? "pending" : "missed";

  if (habit.kind === "check") return "complete";
  if (habit.kind === "count") {
    const value = log.value ?? 0;
    if (value >= (habit.target_value ?? Number.POSITIVE_INFINITY))
      return "complete";
    if (value >= (habit.min_value ?? Number.POSITIVE_INFINITY))
      return "minimum";
    return "missed";
  }

  if (!log.time_of_day || !habit.target_time) return "missed";
  return timeKey(log.time_of_day) <= timeKey(habit.target_time)
    ? "complete"
    : "missed";
}

function isStreakDay(status: HabitDayStatus): boolean {
  return status === "complete" || status === "minimum";
}

export function getHabitStats(
  habit: Habit,
  logs: HabitLog[],
  today: string = getLocalDateString()
): HabitStats {
  const logsByDate = new Map(logs.map((log) => [log.log_date, log]));
  let dateKey = habit.start_date > today ? today : habit.start_date;
  let longestStreak = 0;
  let runningStreak = 0;
  let consistentDays = 0;
  let scheduledDays = 0;

  while (dateKey <= today) {
    const status = getHabitDayStatus(
      habit,
      logsByDate.get(dateKey),
      dateKey,
      today
    );
    if (status !== "off" && status !== "before_start") {
      if (dateKey !== today || status !== "pending") {
        scheduledDays += 1;
        if (isStreakDay(status)) {
          consistentDays += 1;
          runningStreak += 1;
          longestStreak = Math.max(longestStreak, runningStreak);
        } else {
          runningStreak = 0;
        }
      }
    }
    dateKey = shiftDate(dateKey, 1);
  }

  let currentStreak = 0;
  dateKey = today;
  while (dateKey >= habit.start_date) {
    const status = getHabitDayStatus(
      habit,
      logsByDate.get(dateKey),
      dateKey,
      today
    );
    if (status === "pending" && dateKey === today) {
      dateKey = shiftDate(dateKey, -1);
      continue;
    }
    if (status !== "off" && status !== "before_start") {
      if (!isStreakDay(status)) break;
      currentStreak += 1;
    }
    dateKey = shiftDate(dateKey, -1);
  }

  return {
    currentStreak,
    longestStreak,
    consistencyRate:
      scheduledDays === 0 ? 0 : Math.round((consistentDays / scheduledDays) * 100),
    consistentDays,
    scheduledDays,
  };
}
