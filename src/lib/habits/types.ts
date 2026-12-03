export type HabitKind = "check" | "count" | "time_of_day";

export type Habit = {
  id: string;
  user_id: string;
  name: string;
  description: string;
  kind: HabitKind;
  target_value: number | null;
  min_value: number | null;
  target_time: string | null;
  days_of_week: number[];
  start_date: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type HabitLog = {
  user_id: string;
  habit_id: string;
  log_date: string;
  value: number | null;
  time_of_day: string | null;
  created_at: string;
  updated_at: string;
};

export type HabitDraft = Pick<
  Habit,
  | "name"
  | "description"
  | "kind"
  | "target_value"
  | "min_value"
  | "target_time"
  | "days_of_week"
  | "start_date"
>;

export type HabitLogDraft = Pick<
  HabitLog,
  "habit_id" | "log_date" | "value" | "time_of_day"
>;

export type HabitDayStatus =
  | "complete"
  | "minimum"
  | "missed"
  | "pending"
  | "off"
  | "before_start";

export type HabitStats = {
  currentStreak: number;
  longestStreak: number;
  consistencyRate: number;
  consistentDays: number;
  scheduledDays: number;
};
