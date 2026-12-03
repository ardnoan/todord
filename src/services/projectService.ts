import { supabase } from "../supabase";
import type { Project, ProjectDraft } from "../lib/projects/types";

const MIGRATION_FILE = "20261204_task_completion_and_projects.sql";

function requireSupabase() {
  if (!supabase) throw new Error("Supabase belum dikonfigurasi.");
  return supabase;
}

function formatProjectError(
  error: { code?: string; message?: string },
  action: string
): Error {
  const message = error.message ?? "Kesalahan database.";
  if (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    message.includes("Could not find the table") ||
    (message.includes("relation") && message.includes("does not exist"))
  ) {
    return new Error(
      `Tabel proyek belum tersedia. Jalankan supabase/migrations/${MIGRATION_FILE} di Supabase SQL Editor.`
    );
  }
  return new Error(`${action}: ${message}`);
}

export async function fetchProjects(userId: string): Promise<Project[]> {
  const { data, error } = await requireSupabase()
    .from("projects")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw formatProjectError(error, "Gagal memuat proyek");
  return data ?? [];
}

export async function saveProject(
  userId: string,
  draft: ProjectDraft,
  id?: string
): Promise<Project> {
  const client = requireSupabase();
  const payload = { ...draft, updated_at: new Date().toISOString() };
  const query = id
    ? client.from("projects").update(payload).eq("id", id).eq("user_id", userId)
    : client.from("projects").insert({ ...payload, user_id: userId });
  const { data, error } = await query.select("*").single();
  if (error) throw formatProjectError(error, "Gagal menyimpan proyek");
  return data;
}

export async function deleteProject(userId: string, id: string): Promise<void> {
  const { error } = await requireSupabase()
    .from("projects")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw formatProjectError(error, "Gagal menghapus proyek");
}
