import { supabase } from "../supabase";
import { escapeLikePattern, type DiaryEntryMeta } from "../lib/diary";
import type { DiaryEntry } from "../types";

const MIGRATION_FILE = "20261205_diary_entries.sql";

type SaveResult =
  | { saved: true; entry: DiaryEntry }
  | { saved: false; serverEntry: DiaryEntry | null };

type DeleteResult =
  { deleted: true } | { deleted: false; serverEntry: DiaryEntry | null };

function requireSupabase() {
  if (!supabase) throw new Error("Supabase belum dikonfigurasi.");
  return supabase;
}

function requireUser(userId: string) {
  if (!userId) throw new Error("Anda harus masuk untuk membuka Diary.");
}

function formatDiaryError(
  error: { code?: string; message?: string },
  action: string
): Error {
  const message = error.message ?? "Kesalahan database.";
  if (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "PGRST202" ||
    message.includes("Could not find the table") ||
    message.includes("Could not find the function") ||
    (message.includes("relation") && message.includes("does not exist"))
  ) {
    return new Error(
      `Tabel Diary belum tersedia. Jalankan supabase/migrations/${MIGRATION_FILE} di Supabase SQL Editor.`
    );
  }
  return new Error(`${action}: ${message}`);
}

export async function getEntry(
  userId: string,
  date: string
): Promise<DiaryEntry | null> {
  requireUser(userId);
  const { data, error } = await requireSupabase()
    .from("diary_entries")
    .select("*")
    .eq("user_id", userId)
    .eq("entry_date", date)
    .maybeSingle();
  if (error) throw formatDiaryError(error, "Gagal memuat entri Diary");
  return data;
}

export async function listEntryMeta(
  userId: string,
  rangeStart: string,
  rangeEnd: string
): Promise<DiaryEntryMeta[]> {
  requireUser(userId);
  const { data, error } = await requireSupabase().rpc("diary_entry_meta", {
    p_range_start: rangeStart,
    p_range_end: rangeEnd,
  });
  if (error) throw formatDiaryError(error, "Gagal memuat kalender Diary");
  return data ?? [];
}

export async function searchEntries(
  userId: string,
  query: string
): Promise<DiaryEntryMeta[]> {
  requireUser(userId);
  const trimmed = query.trim();
  if (!trimmed) return [];
  const pattern = `%${escapeLikePattern(trimmed)}%`;
  const { data, error } = await requireSupabase().rpc("diary_search_entries", {
    p_pattern: pattern,
    p_query: trimmed,
  });
  if (error) throw formatDiaryError(error, "Gagal mencari entri Diary");
  return data ?? [];
}

export async function upsertEntry(
  userId: string,
  date: string,
  content: string,
  mood: number | null,
  expectedUpdatedAt: string | null
): Promise<SaveResult> {
  requireUser(userId);
  const client = requireSupabase();

  if (!expectedUpdatedAt) {
    const { data, error } = await client
      .from("diary_entries")
      .insert({
        user_id: userId,
        entry_date: date,
        content,
        mood,
      })
      .select("*")
      .maybeSingle();
    if (!error && data) return { saved: true, entry: data };
    if (error?.code === "23505") {
      return {
        saved: false,
        serverEntry: await getEntry(userId, date),
      };
    }
    if (error) throw formatDiaryError(error, "Gagal menyimpan entri Diary");
    throw new Error("Gagal menyimpan entri Diary: respons database kosong.");
  }

  const { data, error } = await client
    .from("diary_entries")
    .update({ content, mood })
    .eq("user_id", userId)
    .eq("entry_date", date)
    .eq("updated_at", expectedUpdatedAt)
    .select("*")
    .maybeSingle();
  if (error) throw formatDiaryError(error, "Gagal menyimpan entri Diary");
  if (data) return { saved: true, entry: data };
  return {
    saved: false,
    serverEntry: await getEntry(userId, date),
  };
}

export async function deleteEntry(
  userId: string,
  date: string,
  expectedUpdatedAt: string | null
): Promise<DeleteResult> {
  requireUser(userId);
  const client = requireSupabase();
  let query = client
    .from("diary_entries")
    .delete()
    .eq("user_id", userId)
    .eq("entry_date", date);
  if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt);
  const { data, error } = await query.select("id").maybeSingle();
  if (error) throw formatDiaryError(error, "Gagal menghapus entri Diary");
  if (data) return { deleted: true };
  const serverEntry = await getEntry(userId, date);
  return serverEntry ? { deleted: false, serverEntry } : { deleted: true };
}
