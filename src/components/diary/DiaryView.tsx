import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  Trash2,
} from "lucide-react";
import { getLocalDateString } from "../../lib/date";
import {
  appendQuickNote,
  buildMonthGrid,
  countWords,
  getDiaryStreak,
  hasContent,
} from "../../lib/diary";
import type { useDiary } from "../../hooks/useDiary";
import { useIsMobile } from "../../hooks/useIsMobile";
import { getEntry } from "../../services/diaryService";

type DiaryViewProps = {
  userId: string;
  diaryData: ReturnType<typeof useDiary>;
};

const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const MOODS = [
  { value: 1, emoji: "😞", label: "Sangat berat" },
  { value: 2, emoji: "🙁", label: "Berat" },
  { value: 3, emoji: "😐", label: "Biasa saja" },
  { value: 4, emoji: "🙂", label: "Baik" },
  { value: 5, emoji: "😄", label: "Sangat baik" },
];
type MobilePane = "today" | "calendar" | "search";

function dateFromKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function formatDiaryDate(dateKey: string): string {
  return dateFromKey(dateKey).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatMonthLabel(date: Date): string {
  return date.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function HighlightedExcerpt({
  excerpt,
  query,
}: {
  excerpt: string;
  query: string;
}) {
  const needle = query.trim();
  if (!needle) return <>{excerpt}</>;
  const parts = excerpt.split(new RegExp(`(${escapeRegExp(needle)})`, "gi"));
  return (
    <>
      {parts.map((part, index) =>
        part.toLocaleLowerCase() === needle.toLocaleLowerCase() ? (
          <mark key={`${index}-${part}`}>{part}</mark>
        ) : (
          <span key={`${index}-${part}`}>{part}</span>
        )
      )}
    </>
  );
}

export function DiaryView({ userId, diaryData }: DiaryViewProps) {
  const isMobile = useIsMobile();
  const diary = diaryData;
  const { search } = diary;
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const [quickNote, setQuickNote] = useState("");
  const [mobilePane, setMobilePane] = useState<MobilePane>("today");
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    Awaited<ReturnType<typeof diary.search>>
  >([]);
  const [searchError, setSearchError] = useState("");
  const [exportError, setExportError] = useState("");
  const today = getLocalDateString();
  const monthGrid = useMemo(
    () => buildMonthGrid(calendarMonth.getFullYear(), calendarMonth.getMonth()),
    [calendarMonth]
  );
  const monthPrefix = `${calendarMonth.getFullYear()}-${String(
    calendarMonth.getMonth() + 1
  ).padStart(2, "0")}`;
  const monthEntries = diary.entryMeta.filter((item) =>
    item.entry_date.startsWith(monthPrefix)
  );
  const writtenDates = diary.entryMeta
    .filter((item) => item.content_length > 0)
    .map((item) => item.entry_date);
  const streak = getDiaryStreak(writtenDates, today);
  const monthWordCount = monthEntries.reduce(
    (total, item) => total + item.word_count,
    0
  );
  const monthEntryDates = useMemo(
    () => new Set(diary.entryMeta.map((item) => item.entry_date)),
    [diary.entryMeta]
  );

  useEffect(() => {
    const textarea = editorRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.max(260, textarea.scrollHeight)}px`;
  }, [diary.content]);

  useEffect(() => {
    function focusEditor() {
      window.setTimeout(() => editorRef.current?.focus(), 0);
    }
    window.addEventListener("ruang:diary-focus", focusEditor);
    return () => window.removeEventListener("ruang:diary-focus", focusEditor);
  }, []);

  useEffect(() => {
    const query = searchQuery.trim();
    if (!query) return;
    const timer = window.setTimeout(() => {
      setSearchError("");
      void search(query)
        .then(setSearchResults)
        .catch((caught: unknown) => {
          setSearchError(
            caught instanceof Error
              ? caught.message
              : "Gagal mencari entri Diary."
          );
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search, searchQuery]);

  async function openDate(date: string) {
    await diary.selectDate(date);
    setMobilePane("today");
  }

  function addQuickNote() {
    if (diary.activeDate !== today) return;
    const next = appendQuickNote(diary.content, quickNote, new Date());
    if (next !== diary.content) {
      diary.setContent(next);
      setQuickNote("");
    }
  }

  async function exportMonth() {
    setExportError("");
    try {
      const entries = await Promise.all(
        monthEntries.map((item) => getEntry(userId, item.entry_date))
      );
      const markdown = entries
        .filter((item) => item && hasContent(item.content))
        .map((item) => `## ${item!.entry_date}\n\n${item!.content}`)
        .join("\n\n");
      const blob = new Blob([markdown], {
        type: "text/markdown;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `diary-${monthPrefix}.md`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (caught) {
      setExportError(
        caught instanceof Error
          ? caught.message
          : "Gagal menyiapkan ekspor Diary."
      );
    }
  }

  async function deleteCurrentEntry() {
    if (!window.confirm("Hapus entri Diary tanggal ini?")) return;
    await diary.removeEntry();
  }

  const editor = (
    <section className="diary-card diary-editor-card" aria-label="Editor Diary">
      <header className="diary-editor-heading">
        <div>
          <span className="diary-eyebrow">ENTRI HARIAN</span>
          <h2>{formatDiaryDate(diary.activeDate)}</h2>
        </div>
        {(diary.entry || hasContent(diary.content)) && (
          <button
            type="button"
            className="diary-icon-button"
            onClick={() => void deleteCurrentEntry()}
            aria-label="Hapus entri hari ini"
            title="Hapus entri"
          >
            <Trash2 size={16} />
          </button>
        )}
      </header>

      {diary.recoveryDraft && (
        <div className="diary-recovery-banner" role="status">
          <span>Ada draft lokal yang belum tersimpan.</span>
          <div>
            <button type="button" onClick={diary.restoreRecoveryDraft}>
              Pulihkan draft
            </button>
            <button type="button" onClick={diary.dismissRecoveryDraft}>
              Abaikan
            </button>
          </div>
        </div>
      )}

      {diary.conflict !== undefined && (
        <div className="diary-conflict-banner" role="alert">
          <strong>Entri ini berubah di perangkat lain</strong>
          <span>Pilih versi yang ingin dipertahankan.</span>
          <div>
            <button type="button" onClick={diary.useServerVersion}>
              Pakai versi server
            </button>
            <button
              type="button"
              onClick={() => void diary.overwriteWithDraft()}
            >
              Timpa dengan versi ini
            </button>
          </div>
        </div>
      )}

      {diary.activeDate === today && (
        <form
          className="diary-quick-note"
          onSubmit={(event) => {
            event.preventDefault();
            addQuickNote();
          }}
        >
          <label htmlFor="diary-quick-note-input">Catat cepat</label>
          <div>
            <input
              id="diary-quick-note-input"
              value={quickNote}
              maxLength={500}
              disabled={diary.status === "loading"}
              onChange={(event) => setQuickNote(event.target.value)}
              placeholder="Tambahkan catatan singkat..."
              aria-label="Catatan cepat"
            />
            <button
              type="submit"
              disabled={!quickNote.trim() || diary.status === "loading"}
            >
              Tambah
            </button>
          </div>
        </form>
      )}

      <label className="diary-textarea-label" htmlFor="diary-entry-content">
        Isi Diary
      </label>
      <textarea
        id="diary-entry-content"
        ref={editorRef}
        className="diary-textarea"
        value={diary.content}
        maxLength={50000}
        disabled={diary.status === "loading"}
        onChange={(event) => diary.setContent(event.target.value)}
        placeholder="Tulis apa pun yang ingin kamu catat..."
        aria-label="Isi Diary"
        aria-describedby="diary-editor-meta"
      />

      <div className="diary-editor-meta" id="diary-editor-meta">
        <span>{countWords(diary.content)} kata</span>
        <span aria-live="polite">
          {diary.status === "loading"
            ? "Memuat..."
            : diary.status === "saving"
              ? "Menyimpan..."
              : diary.status === "error"
                ? "Gagal menyimpan, coba lagi"
                : "Tersimpan"}
        </span>
        {diary.status === "error" && diary.conflict === undefined && (
          <button type="button" onClick={() => void diary.saveNow()}>
            Coba lagi
          </button>
        )}
      </div>
      {diary.error && diary.conflict === undefined && (
        <p className="diary-inline-error" role="alert">
          {diary.error}
        </p>
      )}

      <fieldset className="diary-mood-field">
        <legend>Suasana hati (opsional)</legend>
        <div>
          {MOODS.map((item) => (
            <button
              type="button"
              key={item.value}
              className={diary.mood === item.value ? "selected" : ""}
              aria-label={item.label}
              aria-pressed={diary.mood === item.value}
              disabled={diary.status === "loading"}
              title={item.label}
              onClick={() =>
                diary.setMood(diary.mood === item.value ? null : item.value)
              }
            >
              {item.emoji}
            </button>
          ))}
        </div>
      </fieldset>
    </section>
  );

  const calendar = (
    <section
      className="diary-card diary-calendar-card"
      aria-label="Kalender Diary"
    >
      <div className="diary-calendar-heading">
        <h2>Kalender</h2>
        <div>
          <button
            type="button"
            className="diary-icon-button"
            aria-label="Bulan sebelumnya"
            onClick={() =>
              setCalendarMonth(
                (month) =>
                  new Date(month.getFullYear(), month.getMonth() - 1, 1)
              )
            }
          >
            <ChevronLeft size={16} />
          </button>
          <strong>{formatMonthLabel(calendarMonth)}</strong>
          <button
            type="button"
            className="diary-icon-button"
            aria-label="Bulan berikutnya"
            onClick={() =>
              setCalendarMonth(
                (month) =>
                  new Date(month.getFullYear(), month.getMonth() + 1, 1)
              )
            }
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div
        className="diary-calendar-grid"
        role="grid"
        aria-label={formatMonthLabel(calendarMonth)}
      >
        {WEEKDAYS.map((day) => (
          <span className="diary-weekday" key={day} role="columnheader">
            {day}
          </span>
        ))}
        {monthGrid.flatMap((week, weekIndex) =>
          week.map((date, dayIndex) => {
            if (!date) {
              return (
                <span
                  className="diary-calendar-empty"
                  key={`${weekIndex}-${dayIndex}`}
                  role="gridcell"
                />
              );
            }
            const disabled = date > today;
            return (
              <button
                type="button"
                className={`diary-calendar-day${date === today ? " is-today" : ""}${date === diary.activeDate ? " is-selected" : ""}${monthEntryDates.has(date) ? " has-entry" : ""}`}
                key={date}
                role="gridcell"
                disabled={disabled}
                aria-label={`${formatDiaryDate(date)}${monthEntryDates.has(date) ? ", ada entri" : ""}`}
                aria-current={date === today ? "date" : undefined}
                title={formatDiaryDate(date)}
                onClick={() => void openDate(date)}
              >
                {dateFromKey(date).getDate()}
                {monthEntryDates.has(date) && <i aria-hidden="true" />}
              </button>
            );
          })
        )}
      </div>

      <div className="diary-stats">
        <div>
          <strong>{streak}</strong>
          <span>hari streak</span>
        </div>
        <div>
          <strong>{monthEntries.length}</strong>
          <span>entri bulan ini</span>
        </div>
        <div>
          <strong>{monthWordCount}</strong>
          <span>kata bulan ini</span>
        </div>
      </div>

      <button
        type="button"
        className="diary-export-button"
        onClick={() => void exportMonth()}
        disabled={monthEntries.length === 0}
      >
        <Download size={15} /> Unduh bulan ini (.md)
      </button>
      {(diary.metaError || exportError) && (
        <p className="diary-inline-error" role="alert">
          {exportError || diary.metaError}
        </p>
      )}
    </section>
  );

  const searchPanel = (
    <section className="diary-card diary-search-card" aria-label="Cari Diary">
      <h2>Cari entri</h2>
      <label className="diary-search-input">
        <Search size={16} />
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Cari kata dalam Diary..."
          aria-label="Cari kata dalam Diary"
        />
      </label>
      {searchError && (
        <p className="diary-inline-error" role="alert">
          {searchError}
        </p>
      )}
      <div className="diary-search-results" aria-live="polite">
        {searchQuery.trim() &&
          (searchResults.length
            ? searchResults.map((item) => (
                <button
                  type="button"
                  key={item.entry_date}
                  onClick={() => void openDate(item.entry_date)}
                >
                  <strong>{formatDiaryDate(item.entry_date)}</strong>
                  <span>
                    <HighlightedExcerpt
                      excerpt={item.excerpt}
                      query={searchQuery}
                    />
                  </span>
                </button>
              ))
            : !searchError && <p>Tidak ada entri yang cocok.</p>)}
      </div>
    </section>
  );

  return (
    <section className={`diary-shell diary-mobile-pane-${mobilePane}`}>
      <header className="diary-hero">
        <span className="diary-hero-icon">
          <BookOpen size={19} />
        </span>
        <div>
          <span className="diary-eyebrow">RUANG PRIBADI</span>
          <h1>Diary</h1>
          <p>Catat hal-hal yang ingin kamu simpan untuk diri sendiri.</p>
        </div>
        <span className="diary-private-label">Pribadi</span>
      </header>

      {isMobile && (
        <nav className="diary-mobile-tabs" aria-label="Bagian Diary">
          <button
            type="button"
            className={mobilePane === "today" ? "active" : ""}
            aria-pressed={mobilePane === "today"}
            onClick={() => {
              void openDate(today);
              setMobilePane("today");
            }}
          >
            Hari ini
          </button>
          <button
            type="button"
            className={mobilePane === "calendar" ? "active" : ""}
            aria-pressed={mobilePane === "calendar"}
            onClick={() => setMobilePane("calendar")}
          >
            Kalender
          </button>
          <button
            type="button"
            className={mobilePane === "search" ? "active" : ""}
            aria-pressed={mobilePane === "search"}
            onClick={() => setMobilePane("search")}
          >
            Cari
          </button>
        </nav>
      )}

      <div className="diary-layout">
        <aside className="diary-sidebar">
          {calendar}
          {searchPanel}
        </aside>
        <div className="diary-main">{editor}</div>
        {isMobile && (
          <div className="diary-mobile-panel">
            {mobilePane === "calendar" && calendar}
            {mobilePane === "search" && searchPanel}
          </div>
        )}
      </div>
    </section>
  );
}
