import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Archive,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Flame,
  Pencil,
  Plus,
  RotateCcw,
  Target,
  X,
} from "lucide-react";
import { useDialogA11y } from "../../hooks/useDialogA11y";
import { useIsMobile } from "../../hooks/useIsMobile";
import { formatLocalDateString, getLocalDateString } from "../../lib/date";
import {
  getHabitDayStatus,
  getHabitStats,
} from "../../lib/habits/streak";
import type {
  Habit,
  HabitDraft,
  HabitKind,
  HabitLog,
} from "../../lib/habits/types";
import type { useHabits } from "../../hooks/useHabits";

type HabitViewProps = {
  userName: string;
  habitData: ReturnType<typeof useHabits>;
};

type HabitTemplate = {
  name: string;
  description: string;
  kind: HabitKind;
  target_value: number | null;
  min_value: number | null;
  target_time: string | null;
};

const DAY_LABELS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const HABIT_TEMPLATES: HabitTemplate[] = [
  {
    name: "Membaca setiap hari",
    description: "Sisihkan waktu untuk membaca dengan rutin.",
    kind: "count",
    target_value: 10,
    min_value: 2,
    target_time: null,
  },
  {
    name: "Bergerak dengan sadar",
    description: "Luangkan waktu untuk bergerak atau peregangan.",
    kind: "check",
    target_value: null,
    min_value: null,
    target_time: null,
  },
  {
    name: "Rutinitas malam",
    description: "Mulai rutinitas tidur sebelum waktu target.",
    kind: "time_of_day",
    target_value: null,
    min_value: null,
    target_time: "22:30:00",
  },
];

function shiftDate(dateKey: string, amount: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + amount);
  return formatLocalDateString(date);
}

function localDate(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function logKey(habitId: string, date: string) {
  return `${habitId}:${date}`;
}

function formatDay(dateKey: string) {
  return localDate(dateKey).toLocaleDateString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function getStatusLabel(status: ReturnType<typeof getHabitDayStatus>) {
  switch (status) {
    case "complete":
      return "Tuntas";
    case "minimum":
      return "Batas minimum";
    case "missed":
      return "Terlewat";
    case "off":
      return "Hari jeda";
    case "before_start":
      return "Belum dimulai";
    default:
      return "Menunggu";
  }
}

function getHeatmapLevel(
  status: ReturnType<typeof getHabitDayStatus>
): number {
  if (status === "complete") return 4;
  if (status === "minimum") return 2;
  return 0;
}

export function HabitView({ userName, habitData }: HabitViewProps) {
  const isMobile = useIsMobile();
  const {
    habits,
    logs,
    loading,
    error,
    refresh,
    createHabit,
    updateHabit,
    archiveHabit,
    saveLog,
    removeLog,
  } = habitData;
  const today = getLocalDateString();
  const [showArchived, setShowArchived] = useState(false);
  const [habitDialog, setHabitDialog] = useState<
    Habit | null | undefined
  >(undefined);
  const [logDialog, setLogDialog] = useState<{
    habit: Habit;
    date: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    function openNewHabit() {
      setHabitDialog(null);
    }
    window.addEventListener("ruang:habit-new", openNewHabit);
    return () => window.removeEventListener("ruang:habit-new", openNewHabit);
  }, []);

  const logsByDate = useMemo(
    () => new Map(logs.map((log) => [logKey(log.habit_id, log.log_date), log])),
    [logs]
  );
  const visibleHabits = habits.filter((habit) =>
    showArchived ? Boolean(habit.archived_at) : !habit.archived_at
  );
  const todayStatusByHabitId = new Map(
    visibleHabits.map((habit) => [
      habit.id,
      getHabitDayStatus(
        habit,
        logsByDate.get(logKey(habit.id, today)),
        today,
        today
      ),
    ])
  );
  const completedHabits = showArchived
    ? []
    : visibleHabits.filter((habit) => {
        const status = todayStatusByHabitId.get(habit.id);
        return status === "complete" || status === "minimum";
      });
  const unscheduledHabits = showArchived
    ? []
    : visibleHabits.filter((habit) => {
        const status = todayStatusByHabitId.get(habit.id);
        return status === "off" || status === "before_start";
      });
  const actionableHabits = showArchived
    ? []
    : visibleHabits.filter((habit) => {
        const status = todayStatusByHabitId.get(habit.id);
        return (
          status !== "complete" &&
          status !== "minimum" &&
          status !== "off" &&
          status !== "before_start"
        );
      });
  const scheduledTodayCount = completedHabits.length + actionableHabits.length;
  const completionPercent = scheduledTodayCount
    ? Math.round((completedHabits.length / scheduledTodayCount) * 100)
    : 0;

  async function handleSaveHabit(draft: HabitDraft) {
    setBusy(true);
    setActionError("");
    try {
      if (habitDialog) await updateHabit(habitDialog.id, draft);
      else await createHabit(draft);
      setHabitDialog(undefined);
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Gagal menyimpan kebiasaan."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleTemplate(template: HabitTemplate) {
    setBusy(true);
    setActionError("");
    try {
      await createHabit({
        ...template,
        days_of_week: [0, 1, 2, 3, 4, 5, 6],
        start_date: "2027-01-01",
      });
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Gagal menambahkan template."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(habit: Habit) {
    setActionError("");
    try {
      await archiveHabit(habit.id, !habit.archived_at);
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Gagal mengarsipkan."
      );
    }
  }

  async function handleSaveLog(
    habit: Habit,
    date: string,
    input: { value: number | null; time_of_day: string | null }
  ) {
    setBusy(true);
    setActionError("");
    try {
      await saveLog({
        habit_id: habit.id,
        log_date: date,
        value: input.value,
        time_of_day: input.time_of_day,
      });
      setLogDialog(null);
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Gagal mencatat kebiasaan."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveLog(habit: Habit, date: string) {
    setBusy(true);
    setActionError("");
    try {
      await removeLog(habit.id, date);
      setLogDialog(null);
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Gagal menghapus catatan."
      );
    } finally {
      setBusy(false);
    }
  }

  function renderHabitCards(habitList: Habit[]) {
    return habitList.map((habit) => (
      <HabitCard
        key={habit.id}
        habit={habit}
        logs={logsByDate}
        today={today}
        showArchived={showArchived}
        onEdit={() => setHabitDialog(habit)}
        onArchive={() => void handleArchive(habit)}
        onQuickLog={(date) => setLogDialog({ habit, date })}
        onToggleCheck={async (date) => {
          const existing = logsByDate.get(logKey(habit.id, date));
          if (existing) {
            await handleRemoveLog(habit, date);
          } else {
            await handleSaveLog(habit, date, {
              value: null,
              time_of_day: null,
            });
          }
        }}
      />
    ));
  }

  return (
    <section className={`habit-shell${isMobile ? " habit-shell-mobile" : ""}`}>
      <header className="habit-hero">
        <div>
          <span className="habit-eyebrow">RUANG KEBIASAAN</span>
          <h1>Kebiasaan</h1>
          <p>
            Kebiasaan tumbuh dari langkah kecil yang diulang, {userName}.
          </p>
        </div>
        <button
          type="button"
          className="habit-primary-button"
          onClick={() => setHabitDialog(null)}
        >
          <Plus size={17} />
          <span>Tambah</span>
        </button>
      </header>

      {(error || actionError) && (
        <div className="habit-error" role="alert">
          <span>{actionError || error}</span>
          <button type="button" onClick={() => void refresh()}>
            Coba lagi
          </button>
        </div>
      )}

      <div className="habit-section-heading">
        <div>
          <span className="habit-eyebrow">{formatDay(today)}</span>
          <h2>{showArchived ? "Arsip kebiasaan" : "Hari ini"}</h2>
        </div>
        <button
          type="button"
          className="habit-quiet-button"
          onClick={() => setShowArchived((value) => !value)}
        >
          {showArchived ? <RotateCcw size={15} /> : <Archive size={15} />}
          {showArchived ? "Kembali ke aktif" : "Lihat arsip"}
        </button>
      </div>

      {loading && habits.length === 0 ? (
        <div className="habit-empty" role="status">
          <span className="loader" />
          <span>Memuat kebiasaan...</span>
        </div>
      ) : visibleHabits.length > 0 ? (
        showArchived ? (
          <div className="habit-list">{renderHabitCards(visibleHabits)}</div>
        ) : (
          <>
            <section className="habit-focus" aria-label="Ringkasan hari ini">
              <div className="habit-focus-label">
                <strong>
                  {completedHabits.length} dari {scheduledTodayCount} selesai
                </strong>
                <span>
                  {actionableHabits.length
                    ? `${actionableHabits.length} kebiasaan masih menunggu`
                    : scheduledTodayCount
                      ? "Semua kebiasaan terjadwal sudah dicatat"
                      : "Tidak ada jadwal kebiasaan hari ini"}
                </span>
              </div>
              <div
                className="habit-progress-track"
                role="progressbar"
                aria-label="Progress kebiasaan hari ini"
                aria-valuemin={0}
                aria-valuemax={scheduledTodayCount || 1}
                aria-valuenow={completedHabits.length}
              >
                <span style={{ width: `${completionPercent}%` }} />
              </div>
            </section>

            {actionableHabits.length > 0 ? (
              <section className="habit-group">
                <h3 className="habit-group-heading">
                  Perlu dilakukan <span>{actionableHabits.length}</span>
                </h3>
                <div className="habit-list habit-list-focus">
                  {renderHabitCards(actionableHabits)}
                </div>
              </section>
            ) : (
              <p className="habit-all-done">
                Tidak ada kebiasaan yang perlu dilakukan sekarang.
              </p>
            )}

            {completedHabits.length > 0 && (
              <details className="habit-group-disclosure">
                <summary>
                  <span>Sudah dilakukan hari ini</span>
                  <span className="habit-group-summary-meta">
                    <strong>{completedHabits.length}</strong>
                    <ChevronDown size={15} />
                  </span>
                </summary>
                <div className="habit-list habit-list-focus">
                  {renderHabitCards(completedHabits)}
                </div>
              </details>
            )}

            {unscheduledHabits.length > 0 && (
              <details className="habit-group-disclosure">
                <summary>
                  <span>Jeda atau belum dimulai</span>
                  <span className="habit-group-summary-meta">
                    <strong>{unscheduledHabits.length}</strong>
                    <ChevronDown size={15} />
                  </span>
                </summary>
                <div className="habit-list habit-list-focus">
                  {renderHabitCards(unscheduledHabits)}
                </div>
              </details>
            )}
          </>
        )
      ) : showArchived ? (
        <div className="habit-empty">
          <Archive size={22} />
          <h3>Belum ada kebiasaan di arsip</h3>
          <p>Kebiasaan yang diarsipkan akan muncul di sini.</p>
        </div>
      ) : habits.length === 0 ? (
        <div className="habit-empty-state">
          <div className="habit-empty">
            <Target size={23} />
            <h3>Mulai dari satu kebiasaan kecil</h3>
            <p>
              Buat sendiri atau pilih template 2027. Template tidak ditambahkan
              sampai kamu memilihnya.
            </p>
          </div>
          <div className="habit-template-grid">
            {HABIT_TEMPLATES.map((template) => (
              <article className="habit-template-card" key={template.name}>
                <span className="habit-template-year">TEMPLATE · 2027</span>
                <h3>{template.name}</h3>
                <p>{template.description}</p>
                <button
                  type="button"
                  className="habit-quiet-button"
                  disabled={busy}
                  onClick={() => void handleTemplate(template)}
                >
                  <Plus size={14} /> Gunakan template
                </button>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <div className="habit-empty">
          <Archive size={22} />
          <h3>Tidak ada kebiasaan aktif</h3>
          <p>Semua kebiasaan sedang diarsipkan.</p>
        </div>
      )}

      {habitDialog !== undefined && (
        <HabitFormDialog
          habit={habitDialog}
          busy={busy}
          onClose={() => {
            if (!busy) setHabitDialog(undefined);
          }}
          onSave={handleSaveHabit}
        />
      )}
      {logDialog && (
        <HabitLogDialog
          key={logKey(logDialog.habit.id, logDialog.date)}
          habit={logDialog.habit}
          date={logDialog.date}
          existing={logsByDate.get(logKey(logDialog.habit.id, logDialog.date))}
          busy={busy}
          error={actionError}
          onClose={() => setLogDialog(null)}
          onSave={(input) => handleSaveLog(logDialog.habit, logDialog.date, input)}
          onRemove={() => handleRemoveLog(logDialog.habit, logDialog.date)}
        />
      )}
    </section>
  );
}

function HabitCard({
  habit,
  logs,
  today,
  showArchived,
  onEdit,
  onArchive,
  onQuickLog,
  onToggleCheck,
}: {
  habit: Habit;
  logs: Map<string, HabitLog>;
  today: string;
  showArchived: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onQuickLog: (date: string) => void;
  onToggleCheck: (date: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const todayLog = logs.get(logKey(habit.id, today));
  const todayStatus = getHabitDayStatus(habit, todayLog, today, today);
  const stats = getHabitStats(
    habit,
    Array.from(logs.values()).filter((log) => log.habit_id === habit.id),
    today
  );
  const trendDates = Array.from({ length: 7 }, (_, index) =>
    shiftDate(today, index - 6)
  );
  const calendarStart = shiftDate(today, -(todayDayIndex(today) + 15 * 7));
  const calendarDates = Array.from({ length: 16 * 7 }, (_, index) =>
    shiftDate(calendarStart, index)
  );
  const targetDescription =
    habit.kind === "count"
      ? `Target ${habit.target_value} · minimum ${habit.min_value ?? habit.target_value}`
      : habit.kind === "time_of_day"
        ? `Sebelum ${habit.target_time?.slice(0, 5)}`
        : "Cukup tandai selesai";
  const actionComplete =
    todayStatus === "complete" || todayStatus === "minimum";
  const progressLabel =
    habit.kind === "count"
      ? `${todayLog?.value ?? 0}/${habit.target_value ?? 0}`
      : `≤ ${habit.target_time?.slice(0, 5) ?? "—"}`;
  const disabledToday =
    showArchived || todayStatus === "off" || todayStatus === "before_start";

  return (
    <article className={`habit-card${expanded ? " is-expanded" : ""}`}>
      <div className="habit-card-header">
        {!showArchived && (
          habit.kind === "check" || actionComplete ? (
            <button
              type="button"
              className={`habit-compact-action${actionComplete ? " is-complete" : ""}`}
              onClick={() =>
                habit.kind === "check"
                  ? void onToggleCheck(today)
                  : onQuickLog(today)
              }
              disabled={disabledToday}
              aria-label={
                habit.kind === "check"
                  ? `${actionComplete ? "Batalkan" : "Tandai"} ${habit.name} hari ini`
                  : `${actionComplete ? "Ubah catatan" : "Catat"} ${habit.name} hari ini`
              }
              title={getStatusLabel(todayStatus)}
            >
              <Check size={15} />
            </button>
          ) : (
            <button
              type="button"
              className="habit-compact-progress"
              onClick={() => onQuickLog(today)}
              disabled={disabledToday}
              aria-label={`Catat ${habit.name}: ${progressLabel}`}
              title={getStatusLabel(todayStatus)}
            >
              {progressLabel}
            </button>
          )
        )}
        {showArchived && (
          <button
            type="button"
            className="habit-compact-restore"
            onClick={onArchive}
            aria-label={`Pulihkan ${habit.name}`}
          >
            <RotateCcw size={14} />
            Pulihkan
          </button>
        )}
        <button
          type="button"
          className="habit-card-title"
          aria-expanded={expanded}
          aria-controls={`habit-details-${habit.id}`}
          onClick={() => setExpanded((value) => !value)}
        >
          <span className="habit-card-name" title={habit.name}>
            {habit.name}
          </span>
          <span className="habit-target" title={targetDescription}>
            {habit.kind === "time_of_day" ? (
              <Clock3 size={12} />
            ) : (
              <Target size={12} />
            )}
            {targetDescription}
          </span>
        </button>
        {stats.currentStreak > 0 && (
          <span
            className="habit-streak-chip"
            aria-label={`${stats.currentStreak} hari streak`}
          >
            <Flame size={13} /> {stats.currentStreak}
          </span>
        )}
        <button
          type="button"
          className="habit-expand-button"
          aria-expanded={expanded}
          aria-controls={`habit-details-${habit.id}`}
          aria-label={`${expanded ? "Tutup" : "Buka"} detail ${habit.name}`}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
      </div>

      {expanded && (
        <div className="habit-details" id={`habit-details-${habit.id}`}>
          {habit.description && (
            <p className="habit-card-description">{habit.description}</p>
          )}
          <div className="habit-expanded-actions">
            <button
              type="button"
              className="habit-quiet-button"
              onClick={onEdit}
              aria-label={`Edit ${habit.name}`}
            >
              <Pencil size={14} /> Edit
            </button>
            {showArchived ? (
              <button
                type="button"
                className="habit-quiet-button"
                onClick={onArchive}
                aria-label={`Pulihkan ${habit.name}`}
              >
                <RotateCcw size={14} /> Pulihkan
              </button>
            ) : (
              <button
                type="button"
                className="habit-quiet-button"
                onClick={onArchive}
                aria-label={`Arsipkan ${habit.name}`}
              >
                <Archive size={14} /> Arsipkan
              </button>
            )}
          </div>
          <div className="habit-stats">
            <div className="habit-stat">
              <Flame size={15} />
              <strong>{stats.currentStreak}</strong>
              <span>streak</span>
            </div>
            <div className="habit-stat">
              <span className="habit-stat-icon">%</span>
              <strong>{stats.consistencyRate}%</strong>
              <span>konsistensi</span>
            </div>
            <div className="habit-stat">
              <span className="habit-stat-icon">↗</span>
              <strong>{stats.longestStreak}</strong>
              <span>terpanjang</span>
            </div>
          </div>

          <div className="habit-history">
            <div className="habit-subheading">
              <h4>7 hari terakhir</h4>
              <span>Ketuk tanggal untuk mengubah catatan</span>
            </div>
            <div className="habit-week-strip">
              {trendDates.map((date) => {
                const dateObject = localDate(date);
                const status = getHabitDayStatus(
                  habit,
                  logs.get(logKey(habit.id, date)),
                  date,
                  today
                );
                const isEditable =
                  date <= today && date >= shiftDate(today, -6);
                return (
                  <button
                    type="button"
                    key={date}
                    className={`habit-day-button habit-day-${status}${date === today ? " is-today" : ""}`}
                    disabled={
                      !isEditable ||
                      status === "off" ||
                      status === "before_start"
                    }
                    onClick={() => {
                      if (habit.kind === "check") void onToggleCheck(date);
                      else onQuickLog(date);
                    }}
                    aria-label={`${formatDay(date)}: ${getStatusLabel(status)}${isEditable ? ", ubah" : ""}`}
                    title={`${formatDay(date)} · ${getStatusLabel(status)}`}
                  >
                    <span>{DAY_LABELS[dateObject.getDay()]}</span>
                    <strong>{dateObject.getDate()}</strong>
                    <i aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>

          <details className="habit-heatmap-details">
            <summary>
              Riwayat 16 minggu <ChevronDown size={15} />
            </summary>
            <div className="habit-heatmap-scroll">
              <div
                className="habit-heatmap-grid"
                aria-label="Heatmap kebiasaan 16 minggu"
              >
                {calendarDates.map((date) => {
                  const status = getHabitDayStatus(
                    habit,
                    logs.get(logKey(habit.id, date)),
                    date,
                    today
                  );
                  return (
                    <button
                      type="button"
                      key={date}
                      className={`heatmap-cell heatmap-level-${getHeatmapLevel(status)}${date === today ? " heatmap-cell-today" : ""}`}
                      title={`${formatDay(date)} · ${getStatusLabel(status)}`}
                      aria-label={`${formatDay(date)}: ${getStatusLabel(status)}`}
                      disabled={
                        date > today ||
                        status === "off" ||
                        status === "before_start"
                      }
                      onClick={() => {
                        if (habit.kind === "check") void onToggleCheck(date);
                        else onQuickLog(date);
                      }}
                    />
                  );
                })}
              </div>
            </div>
            <div className="habit-heatmap-legend">
              <span>Belum tercatat</span>
              <i className="heatmap-cell heatmap-level-0" />
              <i className="heatmap-cell heatmap-level-2" />
              <i className="heatmap-cell heatmap-level-4" />
              <span>Tuntas</span>
            </div>
          </details>
        </div>
      )}
    </article>
  );
}

function todayDayIndex(dateKey: string) {
  return localDate(dateKey).getDay();
}

function HabitFormDialog({
  habit,
  busy,
  onClose,
  onSave,
}: {
  habit: Habit | null;
  busy: boolean;
  onClose: () => void;
  onSave: (draft: HabitDraft) => Promise<void>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useDialogA11y(true, onClose, formRef);
  const [name, setName] = useState(habit?.name ?? "");
  const [description, setDescription] = useState(habit?.description ?? "");
  const [kind, setKind] = useState<HabitKind>(habit?.kind ?? "check");
  const [targetValue, setTargetValue] = useState(
    String(habit?.target_value ?? 10)
  );
  const [minValue, setMinValue] = useState(String(habit?.min_value ?? 1));
  const [targetTime, setTargetTime] = useState(
    habit?.target_time?.slice(0, 5) ?? "22:00"
  );
  const [days, setDays] = useState<number[]>(
    habit?.days_of_week ?? [0, 1, 2, 3, 4, 5, 6]
  );
  const [startDate, setStartDate] = useState(
    habit?.start_date ?? getLocalDateString()
  );
  const [formError, setFormError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setFormError("Nama kebiasaan wajib diisi.");
      return;
    }
    if (days.length === 0) {
      setFormError("Pilih setidaknya satu hari aktif.");
      return;
    }
    const target = Number(targetValue);
    const minimum = Number(minValue);
    if (
      kind === "count" &&
      (!Number.isFinite(target) ||
        target <= 0 ||
        !Number.isFinite(minimum) ||
        minimum <= 0 ||
        minimum > target)
    ) {
      setFormError("Target dan minimum harus valid; minimum tidak boleh melebihi target.");
      return;
    }
    setFormError("");
    await onSave({
      name: name.trim(),
      description: description.trim(),
      kind,
      target_value: kind === "count" ? target : null,
      min_value: kind === "count" ? minimum : null,
      target_time: kind === "time_of_day" ? `${targetTime}:00` : null,
      days_of_week: days.slice().sort((a, b) => a - b),
      start_date: startDate,
    });
  }

  return (
    <div
      className="habit-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="habit-form-title"
      onClick={onClose}
    >
      <form
        ref={formRef}
        className="habit-modal"
        onSubmit={submit}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="habit-modal-header">
          <div>
            <span className="habit-eyebrow">KEBIASAAN</span>
            <h2 id="habit-form-title">
              {habit ? "Edit kebiasaan" : "Kebiasaan baru"}
            </h2>
          </div>
          <button
            type="button"
            className="habit-icon-button"
            aria-label="Tutup"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        {formError && <p className="habit-error-text" role="alert">{formError}</p>}
        <label className="habit-field">
          <span>Nama</span>
          <input
            autoFocus
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Contoh: Membaca"
            required
          />
        </label>
        <label className="habit-field">
          <span>Catatan <small>(opsional)</small></span>
          <textarea
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label className="habit-field">
          <span>Jenis kebiasaan</span>
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value as HabitKind)}
          >
            <option value="check">Selesai / belum</option>
            <option value="count">Hitungan harian</option>
            <option value="time_of_day">Sebelum waktu tertentu</option>
          </select>
        </label>
        {kind === "count" && (
          <div className="habit-form-row">
            <label className="habit-field">
              <span>Target per hari</span>
              <input
                type="number"
                min="1"
                step="any"
                value={targetValue}
                onChange={(event) => setTargetValue(event.target.value)}
              />
            </label>
            <label className="habit-field">
              <span>Minimum penjaga streak</span>
              <input
                type="number"
                min="1"
                step="any"
                value={minValue}
                onChange={(event) => setMinValue(event.target.value)}
              />
            </label>
          </div>
        )}
        {kind === "time_of_day" && (
          <label className="habit-field">
            <span>Batas waktu harian</span>
            <input
              type="time"
              value={targetTime}
              onChange={(event) => setTargetTime(event.target.value)}
              required
            />
          </label>
        )}
        <fieldset className="habit-days-field">
          <legend>Hari aktif</legend>
          <div className="habit-days-picker">
            {DAY_LABELS.map((label, index) => (
              <button
                type="button"
                key={label}
                className={days.includes(index) ? "selected" : ""}
                aria-pressed={days.includes(index)}
                onClick={() =>
                  setDays((current) =>
                    current.includes(index)
                      ? current.filter((day) => day !== index)
                      : [...current, index]
                  )
                }
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="habit-field">
          <span>Mulai tanggal</span>
          <input
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            required
          />
        </label>
        <div className="habit-modal-actions">
          <button
            type="button"
            className="habit-quiet-button"
            onClick={onClose}
            disabled={busy}
          >
            Batal
          </button>
          <button type="submit" className="habit-primary-button" disabled={busy}>
            {busy ? "Menyimpan..." : "Simpan kebiasaan"}
          </button>
        </div>
      </form>
    </div>
  );
}

function HabitLogDialog({
  habit,
  date,
  existing,
  busy,
  error,
  onClose,
  onSave,
  onRemove,
}: {
  habit: Habit;
  date: string;
  existing?: HabitLog;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (input: {
    value: number | null;
    time_of_day: string | null;
  }) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useDialogA11y(true, onClose, formRef);
  const [value, setValue] = useState(String(existing?.value ?? ""));
  const [time, setTime] = useState(existing?.time_of_day?.slice(0, 5) ?? "");
  const [formError, setFormError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (habit.kind === "count") {
      const count = Number(value);
      if (!value || !Number.isFinite(count) || count < 0) {
        setFormError("Masukkan jumlah yang valid.");
        return;
      }
      await onSave({ value: count, time_of_day: null });
      return;
    }
    if (habit.kind === "time_of_day") {
      if (!time) {
        setFormError("Masukkan waktu yang valid.");
        return;
      }
      await onSave({ value: null, time_of_day: `${time}:00` });
      return;
    }
    await onSave({ value: null, time_of_day: null });
  }

  return (
    <div
      className="habit-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="habit-log-title"
      onClick={onClose}
    >
      <form
        ref={formRef}
        className="habit-modal habit-log-modal"
        onSubmit={submit}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="habit-modal-header">
          <div>
            <span className="habit-eyebrow">{formatDay(date)}</span>
            <h2 id="habit-log-title">{habit.name}</h2>
          </div>
          <button
            type="button"
            className="habit-icon-button"
            aria-label="Tutup"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>
        {error && <p className="habit-error-text" role="alert">{error}</p>}
        {formError && <p className="habit-error-text" role="alert">{formError}</p>}
        {habit.kind === "count" ? (
          <label className="habit-field">
            <span>Jumlah dicapai</span>
            <input
              autoFocus
              type="number"
              min="0"
              step="any"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={`Target: ${habit.target_value}`}
            />
          </label>
        ) : habit.kind === "time_of_day" ? (
          <label className="habit-field">
            <span>Waktu selesai (target sebelum {habit.target_time?.slice(0, 5)})</span>
            <input
              autoFocus
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </label>
        ) : (
          <p className="habit-log-description">
            Tandai kebiasaan ini selesai untuk {formatDay(date)}.
          </p>
        )}
        <div className="habit-modal-actions">
          {existing && (
            <button
              type="button"
              className="habit-quiet-button"
              onClick={() => void onRemove()}
              disabled={busy}
            >
              Hapus catatan
            </button>
          )}
          <button
            type="button"
            className="habit-quiet-button"
            onClick={onClose}
            disabled={busy}
          >
            Batal
          </button>
          <button type="submit" className="habit-primary-button" disabled={busy}>
            {busy ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </form>
    </div>
  );
}
