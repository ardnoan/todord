import { useCallback, useEffect, useRef, useState } from "react";
import { getLocalDateString } from "../lib/date";
import { supabase } from "../supabase";
import { hasContent, type DiaryEntryMeta } from "../lib/diary";
import type { DiaryEntry } from "../types";
import {
  deleteEntry as deleteDiaryEntry,
  getEntry,
  listEntryMeta,
  searchEntries,
  upsertEntry,
} from "../services/diaryService";

const DRAFT_PREFIX = "ruang.diary.draft.v1.";

type DiaryDraft = {
  content: string;
  mood: number | null;
  baseUpdatedAt: string | null;
};

export type DiarySaveStatus = "loading" | "saving" | "saved" | "error";

function draftKey(userId: string, date: string) {
  return `${DRAFT_PREFIX}${userId}.${date}`;
}

function readDraft(userId: string, date: string): DiaryDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(userId, date));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      "content" in parsed &&
      typeof parsed.content === "string" &&
      "mood" in parsed &&
      (typeof parsed.mood === "number" || parsed.mood === null) &&
      "baseUpdatedAt" in parsed &&
      (typeof parsed.baseUpdatedAt === "string" ||
        parsed.baseUpdatedAt === null)
    ) {
      return parsed as DiaryDraft;
    }
  } catch {
    return null;
  }
  return null;
}

function entryMatchesDraft(entry: DiaryEntry | null, draft: DiaryDraft) {
  return (
    (entry?.content ?? "") === draft.content &&
    (entry?.mood ?? null) === draft.mood
  );
}

export function useDiary(userId?: string) {
  const [activeDate, setActiveDate] = useState(getLocalDateString);
  const [entry, setEntry] = useState<DiaryEntry | null>(null);
  const [content, setContent] = useState("");
  const [mood, setMood] = useState<number | null>(null);
  const [status, setStatus] = useState<DiarySaveStatus>("loading");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState<DiaryEntry | null | undefined>();
  const [recoveryDraft, setRecoveryDraft] = useState<DiaryDraft | null>(null);
  const [entryMeta, setEntryMeta] = useState<DiaryEntryMeta[]>([]);
  const [metaError, setMetaError] = useState("");
  const [loadedIdentity, setLoadedIdentity] = useState(
    `${userId ?? ""}:${activeDate}`
  );

  const baseEntryRef = useRef<DiaryEntry | null>(null);
  const draftBaseUpdatedAtRef = useRef<string | null>(null);
  const contentRef = useRef(content);
  const moodRef = useRef(mood);
  const activeDateRef = useRef(activeDate);
  const userIdRef = useRef(userId);
  const loadSequenceRef = useRef(0);
  const savePromiseRef = useRef<{
    key: string;
    promise: Promise<void>;
  } | null>(null);

  useEffect(() => {
    contentRef.current = content;
    moodRef.current = mood;
    activeDateRef.current = activeDate;
    userIdRef.current = userId;
  }, [activeDate, content, mood, userId]);

  const writeDraft = useCallback(
    (draftContent = contentRef.current, draftMood = moodRef.current) => {
      if (!userId) return;
      try {
        localStorage.setItem(
          draftKey(userId, activeDate),
          JSON.stringify({
            content: draftContent,
            mood: draftMood,
            baseUpdatedAt: draftBaseUpdatedAtRef.current,
          } satisfies DiaryDraft)
        );
      } catch {
        setError("Draft lokal tidak dapat disimpan di perangkat ini.");
      }
    },
    [activeDate, userId]
  );

  const removeDraft = useCallback(
    (date = activeDate) => {
      if (!userId) return;
      try {
        localStorage.removeItem(draftKey(userId, date));
      } catch {
        setError("Draft lokal tidak dapat dihapus dari perangkat ini.");
      }
    },
    [activeDate, userId]
  );

  const refreshActivityMeta = useCallback(async (ownerId: string) => {
    try {
      const meta = await listEntryMeta(
        ownerId,
        "1900-01-01",
        getLocalDateString()
      );
      if (userIdRef.current === ownerId) setEntryMeta(meta);
    } catch (caught) {
      if (userIdRef.current === ownerId) {
        setMetaError(
          caught instanceof Error
            ? caught.message
            : "Gagal memuat kalender Diary."
        );
      }
    }
  }, []);

  const saveNow = useCallback((): Promise<void> => {
    if (!userId) return Promise.resolve();
    if (conflict !== undefined) return Promise.resolve();

    const date = activeDate;
    const key = `${userId}:${date}`;
    if (savePromiseRef.current?.key === key) {
      return savePromiseRef.current.promise;
    }
    const draftContent = contentRef.current;
    const draftMood = moodRef.current;
    const baseEntry = baseEntryRef.current;
    if (
      (baseEntry?.content ?? "") === draftContent &&
      (baseEntry?.mood ?? null) === draftMood
    ) {
      return Promise.resolve();
    }
    if (!baseEntry && !hasContent(draftContent) && draftMood === null) {
      return Promise.resolve();
    }

    writeDraft(draftContent, draftMood);
    setStatus("saving");
    setError("");

    const pending = (async () => {
      try {
        const result = await upsertEntry(
          userId,
          date,
          draftContent,
          draftMood,
          baseEntry?.updated_at ?? null
        );
        if (result.saved) {
          if (activeDateRef.current === date && userIdRef.current === userId) {
            baseEntryRef.current = result.entry;
            draftBaseUpdatedAtRef.current = result.entry.updated_at;
            setEntry(result.entry);
            setConflict(undefined);
            void refreshActivityMeta(userId);
            if (
              contentRef.current === draftContent &&
              moodRef.current === draftMood
            ) {
              removeDraft(date);
              setStatus("saved");
              setError("");
            }
          }
          return;
        }

        if (activeDateRef.current === date && userIdRef.current === userId) {
          setConflict(result.serverEntry);
          setStatus("error");
          setError("Entri ini berubah di perangkat lain.");
        }
      } catch (caught) {
        writeDraft(draftContent, draftMood);
        if (activeDateRef.current === date && userIdRef.current === userId) {
          setStatus("error");
          setError(
            caught instanceof Error
              ? caught.message
              : "Gagal menyimpan entri Diary."
          );
        }
      }
    })();

    const tracked = pending.finally(() => {
      if (savePromiseRef.current?.promise === tracked) {
        savePromiseRef.current = null;
      }
    });
    savePromiseRef.current = { key, promise: tracked };
    return tracked;
  }, [
    activeDate,
    conflict,
    refreshActivityMeta,
    removeDraft,
    userId,
    writeDraft,
  ]);

  const refreshMeta = useCallback(
    async (rangeStart: string, rangeEnd: string) => {
      if (!userId) {
        setEntryMeta([]);
        return [];
      }
      setMetaError("");
      try {
        const meta = await listEntryMeta(userId, rangeStart, rangeEnd);
        if (userIdRef.current === userId) setEntryMeta(meta);
        return meta;
      } catch (caught) {
        const message =
          caught instanceof Error
            ? caught.message
            : "Gagal memuat kalender Diary.";
        setMetaError(message);
        throw caught;
      }
    },
    [userId]
  );

  const search = useCallback(
    (query: string) =>
      userId ? searchEntries(userId, query) : Promise.resolve([]),
    [userId]
  );

  useEffect(() => {
    const sequence = ++loadSequenceRef.current;
    if (!userId) {
      baseEntryRef.current = null;
      draftBaseUpdatedAtRef.current = null;
      return;
    }

    void (async () => {
      let loadedEntry: DiaryEntry | null = null;
      let loadError = "";
      try {
        loadedEntry = await getEntry(userId, activeDate);
      } catch (caught) {
        loadError =
          caught instanceof Error
            ? caught.message
            : "Gagal memuat entri Diary.";
      }
      if (sequence !== loadSequenceRef.current) return;

      baseEntryRef.current = loadedEntry;
      draftBaseUpdatedAtRef.current = loadedEntry?.updated_at ?? null;
      setEntry(loadedEntry);
      setContent(loadedEntry?.content ?? "");
      setMood(loadedEntry?.mood ?? null);
      const localDraft = readDraft(userId, activeDate);
      if (localDraft && !entryMatchesDraft(loadedEntry, localDraft)) {
        draftBaseUpdatedAtRef.current = localDraft.baseUpdatedAt;
        setRecoveryDraft(localDraft);
        if (localDraft.baseUpdatedAt !== (loadedEntry?.updated_at ?? null)) {
          setConflict(loadedEntry);
        }
        if (loadError) {
          setContent(localDraft.content);
          setMood(localDraft.mood);
        }
      } else if (localDraft) {
        removeDraft(activeDate);
      }
      setError(loadError);
      setStatus(loadError ? "error" : "saved");
      setLoadedIdentity(`${userId}:${activeDate}`);
    })();
  }, [activeDate, removeDraft, userId]);

  useEffect(() => {
    if (
      !userId ||
      loadedIdentity !== `${userId}:${activeDate}` ||
      conflict !== undefined ||
      status === "saving" ||
      status === "error"
    ) {
      return;
    }
    const baseEntry = baseEntryRef.current;
    if (
      (baseEntry?.content ?? "") === content &&
      (baseEntry?.mood ?? null) === mood
    ) {
      return;
    }
    if (!baseEntry && !hasContent(content) && mood === null) return;
    writeDraft(content, mood);
    const timer = window.setTimeout(() => void saveNow(), 800);
    return () => window.clearTimeout(timer);
  }, [
    activeDate,
    content,
    conflict,
    loadedIdentity,
    mood,
    saveNow,
    status,
    userId,
    writeDraft,
  ]);

  useEffect(() => {
    if (!userId) return;
    const flush = () => {
      writeDraft();
      void saveNow();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const onBeforeUnload = () => flush();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("beforeunload", onBeforeUnload);
      flush();
    };
  }, [saveNow, userId, writeDraft]);

  useEffect(() => {
    if (!userId) return;
    if (!supabase) return;
    const client = supabase;
    const channel = client
      .channel(`diary-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "diary_entries",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const row = (payload.new ?? payload.old) as Partial<DiaryEntry>;
          const changedDate = row.entry_date;
          if (!changedDate || changedDate !== activeDateRef.current) return;
          void getEntry(userId, changedDate)
            .then((serverEntry) => {
              if (
                activeDateRef.current !== changedDate ||
                userIdRef.current !== userId
              ) {
                return;
              }
              const baseEntry = baseEntryRef.current;
              if (serverEntry?.updated_at === baseEntry?.updated_at) return;
              const draft: DiaryDraft = {
                content: contentRef.current,
                mood: moodRef.current,
                baseUpdatedAt: baseEntry?.updated_at ?? null,
              };
              if (entryMatchesDraft(serverEntry, draft)) {
                baseEntryRef.current = serverEntry;
                draftBaseUpdatedAtRef.current = serverEntry?.updated_at ?? null;
                setEntry(serverEntry);
                removeDraft(activeDateRef.current);
                setConflict(undefined);
                setStatus("saved");
                return;
              }
              if (
                (baseEntry?.content ?? "") !== draft.content ||
                (baseEntry?.mood ?? null) !== draft.mood
              ) {
                writeDraft();
                setConflict(serverEntry);
                setStatus("error");
                setError("Entri ini berubah di perangkat lain.");
                return;
              }
              baseEntryRef.current = serverEntry;
              draftBaseUpdatedAtRef.current = serverEntry?.updated_at ?? null;
              setEntry(serverEntry);
              setContent(serverEntry?.content ?? "");
              setMood(serverEntry?.mood ?? null);
              setStatus("saved");
            })
            .catch((caught: unknown) => {
              setStatus("error");
              setError(
                caught instanceof Error
                  ? caught.message
                  : "Gagal memeriksa perubahan Diary."
              );
            });
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [removeDraft, userId, writeDraft]);

  const selectDate = useCallback(
    async (date: string) => {
      if (date > getLocalDateString()) return;
      await saveNow();
      setActiveDate(date);
    },
    [saveNow]
  );

  const restoreRecoveryDraft = useCallback(() => {
    if (!recoveryDraft) return;
    setContent(recoveryDraft.content);
    setMood(recoveryDraft.mood);
    setRecoveryDraft(null);
  }, [recoveryDraft]);

  const dismissRecoveryDraft = useCallback(() => {
    setRecoveryDraft(null);
    if (conflict === undefined) removeDraft();
  }, [conflict, removeDraft]);

  const useServerVersion = useCallback(() => {
    if (conflict === undefined) return;
    baseEntryRef.current = conflict;
    draftBaseUpdatedAtRef.current = conflict?.updated_at ?? null;
    setEntry(conflict);
    setContent(conflict?.content ?? "");
    setMood(conflict?.mood ?? null);
    setConflict(undefined);
    setRecoveryDraft(null);
    removeDraft();
    setStatus("saved");
    setError("");
  }, [conflict, removeDraft]);

  const overwriteWithDraft = useCallback(async () => {
    if (conflict === undefined || !userId) return;
    const draftContent = contentRef.current;
    const draftMood = moodRef.current;
    setStatus("saving");
    setError("");
    try {
      const result = await upsertEntry(
        userId,
        activeDate,
        draftContent,
        draftMood,
        conflict?.updated_at ?? null
      );
      if (!result.saved) {
        setConflict(result.serverEntry);
        setStatus("error");
        setError("Entri ini berubah di perangkat lain.");
        return;
      }
      baseEntryRef.current = result.entry;
      draftBaseUpdatedAtRef.current = result.entry.updated_at;
      setEntry(result.entry);
      setConflict(undefined);
      void refreshActivityMeta(userId);
      setRecoveryDraft(null);
      removeDraft();
      setStatus("saved");
      setError("");
    } catch (caught) {
      writeDraft(draftContent, draftMood);
      setStatus("error");
      setError(
        caught instanceof Error
          ? caught.message
          : "Gagal menyimpan entri Diary."
      );
    }
  }, [
    activeDate,
    conflict,
    refreshActivityMeta,
    removeDraft,
    userId,
    writeDraft,
  ]);

  const removeEntry = useCallback(async () => {
    if (!userId) return;
    setError("");
    try {
      const result = await deleteDiaryEntry(
        userId,
        activeDate,
        baseEntryRef.current?.updated_at ?? null
      );
      if (!result.deleted) {
        setConflict(result.serverEntry);
        setStatus("error");
        setError("Entri ini berubah di perangkat lain.");
        return;
      }
      baseEntryRef.current = null;
      draftBaseUpdatedAtRef.current = null;
      setEntry(null);
      setContent("");
      setMood(null);
      setConflict(undefined);
      setRecoveryDraft(null);
      removeDraft();
      setStatus("saved");
      setError("");
      void refreshActivityMeta(userId);
    } catch (caught) {
      setStatus("error");
      setError(
        caught instanceof Error
          ? caught.message
          : "Gagal menghapus entri Diary."
      );
    }
  }, [activeDate, refreshActivityMeta, removeDraft, userId]);

  const isLoadedForSelection =
    loadedIdentity === `${userId ?? ""}:${activeDate}`;
  return {
    activeDate,
    selectDate,
    entry: isLoadedForSelection && userId ? entry : null,
    content: isLoadedForSelection && userId ? content : "",
    setContent,
    mood: isLoadedForSelection && userId ? mood : null,
    setMood,
    status: isLoadedForSelection ? status : "loading",
    error: isLoadedForSelection ? error : "",
    conflict: isLoadedForSelection ? conflict : undefined,
    recoveryDraft: isLoadedForSelection ? recoveryDraft : null,
    restoreRecoveryDraft,
    dismissRecoveryDraft,
    useServerVersion,
    overwriteWithDraft,
    saveNow,
    removeEntry,
    entryMeta,
    metaError,
    refreshMeta,
    search,
  };
}
