import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import { formatLocalDateString, getLocalDateString } from "../lib/date";
import type {
  Habit,
  HabitDraft,
  HabitLog,
  HabitLogDraft,
} from "../lib/habits/types";
import {
  archiveHabit as archiveHabitRequest,
  deleteHabit as deleteHabitRequest,
  deleteHabitLog as deleteHabitLogRequest,
  fetchHabitLogs,
  fetchHabits,
  saveHabit,
  upsertHabitLog,
} from "../services/habitService";

const LOG_RANGE_DAYS = 120;
const CACHE_PREFIX = "ruang.habits.v1.";

type HabitState = {
  ownerId: string | undefined;
  habits: Habit[];
  logs: HabitLog[];
};

function cacheKey(userId: string) {
  return `${CACHE_PREFIX}${userId}`;
}

function readCache(userId?: string): Omit<HabitState, "ownerId"> {
  if (!userId) return { habits: [], logs: [] };
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    if (!raw) return { habits: [], logs: [] };
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      "habits" in parsed &&
      "logs" in parsed &&
      Array.isArray(parsed.habits) &&
      Array.isArray(parsed.logs)
    ) {
      return {
        habits: parsed.habits as Habit[],
        logs: parsed.logs as HabitLog[],
      };
    }
  } catch {
    // Ignore malformed local cache and recover from Supabase.
  }
  return { habits: [], logs: [] };
}

function shiftLocalDate(dateKey: string, amount: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + amount);
  return formatLocalDateString(date);
}

function makeOptimisticLog(
  userId: string,
  draft: HabitLogDraft,
  previous?: HabitLog
): HabitLog {
  const timestamp = new Date().toISOString();
  return {
    ...previous,
    ...draft,
    user_id: userId,
    created_at: previous?.created_at ?? timestamp,
    updated_at: timestamp,
  };
}

export function useHabits(userId?: string) {
  const [state, setState] = useState<HabitState>(() => ({
    ownerId: userId,
    ...readCache(userId),
  }));
  const [loading, setLoading] = useState(Boolean(userId));
  const [error, setError] = useState("");

  const data = useMemo(
    () =>
      state.ownerId === userId
        ? { habits: state.habits, logs: state.logs }
        : readCache(userId),
    [state, userId]
  );
  const updateData = useCallback(
    (
      updater: (
        previous: Omit<HabitState, "ownerId">
      ) => Omit<HabitState, "ownerId">
    ) => {
      setState((previous) => {
        const current =
          previous.ownerId === userId
            ? { habits: previous.habits, logs: previous.logs }
            : readCache(userId);
        return { ownerId: userId, ...updater(current) };
      });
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
    const today = getLocalDateString();
    const fromDate = shiftLocalDate(today, -(LOG_RANGE_DAYS - 1));
    try {
      const [habits, logs] = await Promise.all([
        fetchHabits(userId),
        fetchHabitLogs(userId, fromDate, today),
      ]);
      updateData(() => ({ habits, logs }));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Gagal memuat data kebiasaan."
      );
    } finally {
      setLoading(false);
    }
  }, [updateData, userId]);

  useEffect(() => {
    void Promise.resolve().then(refresh);
    const client = supabase;
    if (!userId || !client) return;

    const channel = client
      .channel(`habits-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "habits",
          filter: `user_id=eq.${userId}`,
        },
        () => void refresh()
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "habit_logs",
          filter: `user_id=eq.${userId}`,
        },
        () => void refresh()
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [refresh, userId]);

  useEffect(() => {
    if (!userId || state.ownerId !== userId) return;
    try {
      localStorage.setItem(
        cacheKey(userId),
        JSON.stringify({ habits: state.habits, logs: state.logs })
      );
    } catch {
      // Local cache is an optimization; Supabase remains the source of truth.
    }
  }, [state, userId]);

  const createHabit = useCallback(
    async (draft: HabitDraft) => {
      if (!userId) throw new Error("Anda harus masuk untuk menyimpan kebiasaan.");
      const timestamp = new Date().toISOString();
      const optimistic: Habit = {
        id: crypto.randomUUID(),
        user_id: userId,
        ...draft,
        archived_at: null,
        created_at: timestamp,
        updated_at: timestamp,
      };
      updateData((previous) => ({
        ...previous,
        habits: [optimistic, ...previous.habits],
      }));
      try {
        const saved = await saveHabit(userId, draft);
        updateData((previous) => ({
          ...previous,
          habits: previous.habits.map((habit) =>
            habit.id === optimistic.id ? saved : habit
          ),
        }));
        return saved;
      } catch (caught) {
        updateData((previous) => ({
          ...previous,
          habits: previous.habits.filter(
            (habit) => habit.id !== optimistic.id
          ),
        }));
        setError(caught instanceof Error ? caught.message : "Gagal menyimpan.");
        throw caught;
      }
    },
    [updateData, userId]
  );

  const updateHabit = useCallback(
    async (id: string, draft: HabitDraft) => {
      if (!userId) throw new Error("Anda harus masuk untuk menyimpan kebiasaan.");
      const existing = data.habits.find((habit) => habit.id === id);
      if (!existing) throw new Error("Kebiasaan tidak ditemukan.");
      updateData((previous) => ({
        ...previous,
        habits: previous.habits.map((habit) =>
          habit.id === id ? { ...habit, ...draft } : habit
        ),
      }));
      try {
        const saved = await saveHabit(userId, draft, id);
        updateData((previous) => ({
          ...previous,
          habits: previous.habits.map((habit) =>
            habit.id === id ? saved : habit
          ),
        }));
        return saved;
      } catch (caught) {
        updateData((previous) => ({
          ...previous,
          habits: previous.habits.map((habit) =>
            habit.id === id ? existing : habit
          ),
        }));
        setError(caught instanceof Error ? caught.message : "Gagal menyimpan.");
        throw caught;
      }
    },
    [data.habits, updateData, userId]
  );

  const archiveHabit = useCallback(
    async (id: string, archived: boolean) => {
      if (!userId) throw new Error("Anda harus masuk untuk mengarsipkan.");
      const existing = data.habits.find((habit) => habit.id === id);
      if (!existing) return;
      const optimistic = {
        ...existing,
        archived_at: archived ? new Date().toISOString() : null,
      };
      updateData((previous) => ({
        ...previous,
        habits: previous.habits.map((habit) =>
          habit.id === id ? optimistic : habit
        ),
      }));
      try {
        await archiveHabitRequest(userId, id, archived);
      } catch (caught) {
        updateData((previous) => ({
          ...previous,
          habits: previous.habits.map((habit) =>
            habit.id === id ? existing : habit
          ),
        }));
        setError(
          caught instanceof Error
            ? caught.message
            : "Gagal mengarsipkan kebiasaan."
        );
        throw caught;
      }
    },
    [data.habits, updateData, userId]
  );

  const removeHabit = useCallback(
    async (id: string) => {
      if (!userId) throw new Error("Anda harus masuk untuk menghapus.");
      const existingHabits = data.habits;
      const existingLogs = data.logs;
      updateData((previous) => ({
        habits: previous.habits.filter((habit) => habit.id !== id),
        logs: previous.logs.filter((log) => log.habit_id !== id),
      }));
      try {
        await deleteHabitRequest(userId, id);
      } catch (caught) {
        updateData(() => ({ habits: existingHabits, logs: existingLogs }));
        setError(caught instanceof Error ? caught.message : "Gagal menghapus.");
        throw caught;
      }
    },
    [data.habits, data.logs, updateData, userId]
  );

  const saveLog = useCallback(
    async (draft: HabitLogDraft) => {
      if (!userId) throw new Error("Anda harus masuk untuk mencatat kebiasaan.");
      const existing = data.logs.find(
        (log) =>
          log.habit_id === draft.habit_id && log.log_date === draft.log_date
      );
      const optimistic = makeOptimisticLog(userId, draft, existing);
      updateData((previous) => ({
        ...previous,
        logs: [
          ...previous.logs.filter(
            (log) =>
              log.habit_id !== draft.habit_id ||
              log.log_date !== draft.log_date
          ),
          optimistic,
        ],
      }));
      try {
        const saved = await upsertHabitLog(userId, draft);
        updateData((previous) => ({
          ...previous,
          logs: [
            ...previous.logs.filter(
              (log) =>
                log.habit_id !== saved.habit_id ||
                log.log_date !== saved.log_date
            ),
            saved,
          ],
        }));
        return saved;
      } catch (caught) {
        updateData((previous) => ({
          ...previous,
          logs: [
            ...previous.logs.filter(
              (log) =>
                log.habit_id !== draft.habit_id ||
                log.log_date !== draft.log_date
            ),
            ...(existing ? [existing] : []),
          ],
        }));
        setError(caught instanceof Error ? caught.message : "Gagal mencatat.");
        throw caught;
      }
    },
    [data.logs, updateData, userId]
  );

  const removeLog = useCallback(
    async (habitId: string, logDate: string) => {
      if (!userId) throw new Error("Anda harus masuk untuk menghapus catatan.");
      const existing = data.logs.find(
        (log) => log.habit_id === habitId && log.log_date === logDate
      );
      updateData((previous) => ({
        ...previous,
        logs: previous.logs.filter(
          (log) => log.habit_id !== habitId || log.log_date !== logDate
        ),
      }));
      try {
        await deleteHabitLogRequest(userId, habitId, logDate);
      } catch (caught) {
        updateData((previous) => ({
          ...previous,
          logs: [...previous.logs, ...(existing ? [existing] : [])],
        }));
        setError(caught instanceof Error ? caught.message : "Gagal menghapus.");
        throw caught;
      }
    },
    [data.logs, updateData, userId]
  );

  return {
    habits: data.habits,
    logs: data.logs,
    loading,
    error,
    refresh,
    createHabit,
    updateHabit,
    archiveHabit,
    removeHabit,
    saveLog,
    removeLog,
  };
}
