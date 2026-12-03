import { supabase } from "../supabase";
import type {
  Habit,
  HabitDraft,
  HabitLog,
  HabitLogDraft,
} from "../lib/habits/types";

const MIGRATION_FILE = "20261203_habit_tracker.sql";

function requireSupabase() {
  if (!supabase) {
    throw new Error("Supabase belum dikonfigurasi.");
  }
  return supabase;
}

function formatHabitError(
  error: { code?: string; message?: string },
  action: string
): Error {
  const message = error.message ?? "Kesalahan database.";
  if (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    message.includes("Could not find the table") ||
    message.includes("relation") && message.includes("does not exist")
  ) {
    return new Error(
      `Tabel Habit Tracker belum tersedia. Jalankan supabase/migrations/${MIGRATION_FILE} di Supabase SQL Editor.`
    );
  }
  return new Error(`${action}: ${message}`);
}

function normalizeHabit(row: Habit): Habit {
  return {
    ...row,
    target_value:
      row.target_value === null ? null : Number(row.target_value),
    min_value: row.min_value === null ? null : Number(row.min_value),
    days_of_week: row.days_of_week.map(Number),
  };
}

function normalizeLog(row: HabitLog): HabitLog {
  return {
    ...row,
    value: row.value === null ? null : Number(row.value),
  };
}

export async function fetchHabits(
  userId: string,
  includeArchived = true
): Promise<Habit[]> {
  const client = requireSupabase();
  let query = client
    .from("habits")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (!includeArchived) query = query.is("archived_at", null);

  const { data, error } = await query;
  if (error) throw formatHabitError(error, "Gagal memuat kebiasaan");
  return (data ?? []).map((row) => normalizeHabit(row as Habit));
}

export async function fetchHabitLogs(
  userId: string,
  fromDate: string,
  toDate: string
): Promise<HabitLog[]> {
  const { data, error } = await requireSupabase()
    .from("habit_logs")
    .select("*")
    .eq("user_id", userId)
    .gte("log_date", fromDate)
    .lte("log_date", toDate)
    .order("log_date", { ascending: true });
  if (error) throw formatHabitError(error, "Gagal memuat catatan kebiasaan");
  return (data ?? []).map((row) => normalizeLog(row as HabitLog));
}

export async function saveHabit(
  userId: string,
  draft: HabitDraft,
  id?: string
): Promise<Habit> {
  const client = requireSupabase();
  const query = id
    ? client
        .from("habits")
        .update(draft)
        .eq("id", id)
        .eq("user_id", userId)
    : client.from("habits").insert({ ...draft, user_id: userId });
  const { data, error } = await query.select("*").single();
  if (error) throw formatHabitError(error, "Gagal menyimpan kebiasaan");
  return normalizeHabit(data as Habit);
}

export async function archiveHabit(
  userId: string,
  id: string,
  archived: boolean
): Promise<void> {
  const { error } = await requireSupabase()
    .from("habits")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw formatHabitError(error, "Gagal mengarsipkan kebiasaan");
}

export async function deleteHabit(userId: string, id: string): Promise<void> {
  const { error } = await requireSupabase()
    .from("habits")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw formatHabitError(error, "Gagal menghapus kebiasaan");
}

export async function upsertHabitLog(
  userId: string,
  draft: HabitLogDraft
): Promise<HabitLog> {
  const { data, error } = await requireSupabase()
    .from("habit_logs")
    .upsert(
      { ...draft, user_id: userId },
      { onConflict: "habit_id,log_date" }
    )
    .select("*")
    .single();
  if (error) throw formatHabitError(error, "Gagal menyimpan catatan kebiasaan");
  return normalizeLog(data as HabitLog);
}

export async function deleteHabitLog(
  userId: string,
  habitId: string,
  logDate: string
): Promise<void> {
  const { error } = await requireSupabase()
    .from("habit_logs")
    .delete()
    .eq("user_id", userId)
    .eq("habit_id", habitId)
    .eq("log_date", logDate);
  if (error) throw formatHabitError(error, "Gagal menghapus catatan kebiasaan");
}
