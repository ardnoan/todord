import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import type { Project, ProjectDraft } from "../lib/projects/types";
import {
  deleteProject as deleteProjectRequest,
  fetchProjects,
  saveProject,
} from "../services/projectService";

const CACHE_PREFIX = "ruang.projects.v1.";

type ProjectState = {
  ownerId: string | undefined;
  projects: Project[];
};

function readCache(userId?: string): Project[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${userId}`);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) return parsed as Project[];
  } catch {
    // Recover from Supabase if the local cache is malformed.
  }
  return [];
}

export function useProjects(userId?: string) {
  const [state, setState] = useState<ProjectState>(() => ({
    ownerId: userId,
    projects: readCache(userId),
  }));
  const [loading, setLoading] = useState(Boolean(userId));
  const [error, setError] = useState("");

  const projects = useMemo(
    () => (state.ownerId === userId ? state.projects : readCache(userId)),
    [state, userId]
  );

  const updateProjects = useCallback(
    (updater: (previous: Project[]) => Project[]) => {
      setState((previous) => ({
        ownerId: userId,
        projects: updater(
          previous.ownerId === userId ? previous.projects : readCache(userId)
        ),
      }));
    },
    [userId]
  );

  const refresh = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const nextProjects = await fetchProjects(userId);
      setState({ ownerId: userId, projects: nextProjects });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Gagal memuat proyek."
      );
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(refresh);
    const client = supabase;
    if (!userId || !client) return;
    const channel = client
      .channel(`projects-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "projects",
          filter: `user_id=eq.${userId}`,
        },
        () => void refresh()
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [refresh, userId]);

  useEffect(() => {
    if (!userId || state.ownerId !== userId) return;
    try {
      localStorage.setItem(
        `${CACHE_PREFIX}${userId}`,
        JSON.stringify(state.projects)
      );
    } catch {
      // Cache is an optimization; Supabase remains the source of truth.
    }
  }, [state, userId]);

  const createProject = useCallback(
    async (draft: ProjectDraft) => {
      if (!userId) throw new Error("Anda harus masuk untuk menyimpan proyek.");
      const timestamp = new Date().toISOString();
      const optimistic: Project = {
        id: crypto.randomUUID(),
        user_id: userId,
        ...draft,
        created_at: timestamp,
        updated_at: timestamp,
      };
      updateProjects((previous) => [optimistic, ...previous]);
      try {
        const saved = await saveProject(userId, draft);
        updateProjects((previous) =>
          previous.map((project) =>
            project.id === optimistic.id ? saved : project
          )
        );
        return saved;
      } catch (caught) {
        updateProjects((previous) =>
          previous.filter((project) => project.id !== optimistic.id)
        );
        setError(
          caught instanceof Error ? caught.message : "Gagal menyimpan proyek."
        );
        throw caught;
      }
    },
    [updateProjects, userId]
  );

  const updateProject = useCallback(
    async (id: string, draft: ProjectDraft) => {
      if (!userId) throw new Error("Anda harus masuk untuk menyimpan proyek.");
      const existing = projects.find((project) => project.id === id);
      if (!existing) throw new Error("Proyek tidak ditemukan.");
      const optimistic = {
        ...existing,
        ...draft,
        updated_at: new Date().toISOString(),
      };
      updateProjects((previous) =>
        previous.map((project) => (project.id === id ? optimistic : project))
      );
      try {
        const saved = await saveProject(userId, draft, id);
        updateProjects((previous) =>
          previous.map((project) => (project.id === id ? saved : project))
        );
        return saved;
      } catch (caught) {
        updateProjects((previous) =>
          previous.map((project) => (project.id === id ? existing : project))
        );
        setError(
          caught instanceof Error ? caught.message : "Gagal menyimpan proyek."
        );
        throw caught;
      }
    },
    [projects, updateProjects, userId]
  );

  const removeProject = useCallback(
    async (id: string) => {
      if (!userId) throw new Error("Anda harus masuk untuk menghapus proyek.");
      const existing = projects.find((project) => project.id === id);
      if (!existing) return;
      updateProjects((previous) =>
        previous.filter((project) => project.id !== id)
      );
      try {
        await deleteProjectRequest(userId, id);
      } catch (caught) {
        updateProjects((previous) => [existing, ...previous]);
        setError(
          caught instanceof Error ? caught.message : "Gagal menghapus proyek."
        );
        throw caught;
      }
    },
    [projects, updateProjects, userId]
  );

  return {
    projects,
    loading,
    error,
    refresh,
    createProject,
    updateProject,
    removeProject,
  };
}
