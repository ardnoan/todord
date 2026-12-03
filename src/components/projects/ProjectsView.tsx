import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useDialogA11y } from "../../hooks/useDialogA11y";
import type {
  Project,
  ProjectDraft,
  ProjectStatus,
} from "../../lib/projects/types";
import type { Task } from "../../types";

type ProjectsViewProps = {
  projects: Project[];
  tasks: Task[];
  loading: boolean;
  error: string;
  onCreateProject: (draft: ProjectDraft) => Promise<Project>;
  onUpdateProject: (id: string, draft: ProjectDraft) => Promise<Project>;
  onDeleteProject: (id: string) => Promise<void>;
  onRefresh: () => Promise<void>;
};

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat("id-ID", { month: "long" }).format(
    new Date(2026, index, 1)
  )
);

const STATUS_LABELS: Record<ProjectStatus, string> = {
  active: "Aktif",
  paused: "Dijeda",
  done: "Selesai",
  archived: "Diarsipkan",
};

const EMPTY_DRAFT: ProjectDraft = {
  name: "",
  description: "",
  status: "active",
  target_date: null,
  color: null,
};

function targetMonth(date: string | null): string {
  if (!date) return "Tanpa target";
  const parsed = new Date(`${date}T00:00:00`);
  return parsed.toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
}

export function ProjectsView({
  projects,
  tasks,
  loading,
  error,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onRefresh,
}: ProjectsViewProps) {
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [dialogProject, setDialogProject] = useState<
    Project | null | undefined
  >(undefined);
  const [draft, setDraft] = useState<ProjectDraft>(EMPTY_DRAFT);
  const [dialogError, setDialogError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useDialogA11y(
    dialogProject !== undefined,
    () => setDialogProject(undefined),
    formRef
  );

  const tasksByProject = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of tasks) {
      if (!task.projectId) continue;
      const current = map.get(task.projectId) ?? [];
      current.push(task);
      map.set(task.projectId, current);
    }
    return map;
  }, [tasks]);

  function openCreate(targetDate: string | null = null) {
    setDialogProject(null);
    setDraft({ ...EMPTY_DRAFT, target_date: targetDate });
    setDialogError("");
  }

  function openEdit(project: Project) {
    setDialogProject(project);
    setDraft({
      name: project.name,
      description: project.description,
      status: project.status,
      target_date: project.target_date,
      color: project.color,
    });
    setDialogError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name) {
      setDialogError("Nama proyek wajib diisi.");
      return;
    }
    if (
      draft.status === "done" &&
      dialogProject &&
      dialogProject.status !== "done"
    ) {
      const remaining =
        tasksByProject.get(dialogProject.id)?.filter((task) => !task.completed)
          .length ?? 0;
      if (
        remaining > 0 &&
        !window.confirm(
          `Masih ada ${remaining} tugas aktif. Tetap tandai proyek ini selesai?`
        )
      ) {
        return;
      }
    }
    setBusy(true);
    setDialogError("");
    try {
      if (dialogProject) {
        await onUpdateProject(dialogProject.id, { ...draft, name });
      } else {
        await onCreateProject({ ...draft, name });
      }
      setDialogProject(undefined);
    } catch (caught) {
      setDialogError(
        caught instanceof Error ? caught.message : "Gagal menyimpan proyek."
      );
    } finally {
      setBusy(false);
    }
  }

  async function removeProject(project: Project) {
    const attachedTasks = tasksByProject.get(project.id)?.length ?? 0;
    if (
      !window.confirm(
        `Hapus proyek "${project.name}"? ${attachedTasks} tugas terkait akan tetap ada tanpa proyek.`
      )
    ) {
      return;
    }
    try {
      await onDeleteProject(project.id);
    } catch {
      // The hook exposes the localized error in the view.
    }
  }

  useEffect(() => {
    function handleNewProject() {
      setDialogProject(null);
      setDraft(EMPTY_DRAFT);
      setDialogError("");
    }
    window.addEventListener("ruang:project-new", handleNewProject);
    return () =>
      window.removeEventListener("ruang:project-new", handleNewProject);
  }, []);

  const yearOptions = Array.from(
    { length: 8 },
    (_, index) => new Date().getFullYear() - 2 + index
  );

  return (
    <div className="projects-page">
      <header className="projects-page-header">
        <div>
          <span className="eyebrow">
            <FolderKanban size={12} /> RUANG KERJA · PROYEK
          </span>
          <h1>Proyek yang sedang kamu bangun.</h1>
          <p>Atur target bulanan dan pantau tugas yang menggerakkan proyek.</p>
        </div>
        <button
          type="button"
          className="button-primary"
          onClick={() => openCreate()}
        >
          <Plus size={15} /> Proyek Baru
        </button>
      </header>

      {error && (
        <div className="sync-error projects-error" role="alert">
          {error}
          <button type="button" onClick={() => void onRefresh()}>
            Coba lagi
          </button>
        </div>
      )}

      <section className="projects-year-panel">
        <div className="projects-section-heading">
          <div>
            <h2>Target tahunan</h2>
            <p>Rencanakan hingga satu proyek untuk setiap bulan.</p>
          </div>
          <label className="projects-year-select">
            <CalendarDays size={14} />
            <select
              aria-label="Tahun target"
              value={selectedYear}
              onChange={(event) => setSelectedYear(Number(event.target.value))}
            >
              {yearOptions.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="projects-month-grid">
          {MONTHS.map((month, index) => {
            const monthNumber = String(index + 1).padStart(2, "0");
            const monthProjects = projects.filter((project) =>
              project.target_date?.startsWith(`${selectedYear}-${monthNumber}-`)
            );
            return (
              <div className="projects-month-slot" key={month}>
                <div className="projects-month-slot-heading">
                  <h3>{month}</h3>
                  {monthProjects.length === 0 && (
                    <button
                      type="button"
                      aria-label={`Tambah proyek untuk ${month} ${selectedYear}`}
                      title={`Tambah proyek untuk ${month}`}
                      onClick={() =>
                        openCreate(`${selectedYear}-${monthNumber}-01`)
                      }
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </div>
                {monthProjects.length > 0 ? (
                  monthProjects.map((project) => (
                    <button
                      type="button"
                      className="projects-month-item"
                      key={project.id}
                      onClick={() => openEdit(project)}
                    >
                      <span>{project.name}</span>
                      <ArrowRight size={12} />
                    </button>
                  ))
                ) : (
                  <button
                    type="button"
                    className="projects-month-empty"
                    onClick={() =>
                      openCreate(`${selectedYear}-${monthNumber}-01`)
                    }
                  >
                    Belum ada target
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="projects-list-section">
        <div className="projects-section-heading">
          <div>
            <h2>Semua proyek</h2>
            <p>{projects.length} proyek terdaftar</p>
          </div>
        </div>
        {loading && projects.length === 0 ? (
          <div className="projects-empty-state">Memuat proyek...</div>
        ) : projects.length === 0 ? (
          <div className="projects-empty-state">
            <FolderKanban size={24} />
            <strong>Mulai dari satu ide.</strong>
            <span>
              Buat proyek untuk mengelompokkan tugas dan menetapkan target.
            </span>
            <button
              type="button"
              className="button-primary"
              onClick={() => openCreate()}
            >
              <Plus size={14} /> Buat proyek
            </button>
          </div>
        ) : (
          <div className="projects-card-grid">
            {projects.map((project) => {
              const projectTasks = tasksByProject.get(project.id) ?? [];
              const completedCount = projectTasks.filter(
                (task) => task.completed
              ).length;
              const remainingCount = projectTasks.length - completedCount;
              const progress =
                projectTasks.length === 0
                  ? 0
                  : Math.round((completedCount / projectTasks.length) * 100);
              return (
                <article className="project-card" key={project.id}>
                  <div className="project-card-top">
                    <span className={`project-status status-${project.status}`}>
                      {STATUS_LABELS[project.status]}
                    </span>
                    <div className="project-card-actions">
                      <button
                        type="button"
                        aria-label={`Edit proyek ${project.name}`}
                        title="Edit proyek"
                        onClick={() => openEdit(project)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus proyek ${project.name}`}
                        title="Hapus proyek"
                        onClick={() => void removeProject(project)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <h3>{project.name}</h3>
                  {project.description && <p>{project.description}</p>}
                  <span className="project-target">
                    <CalendarDays size={13} />{" "}
                    {targetMonth(project.target_date)}
                  </span>
                  <div className="project-progress-label">
                    <span>
                      {completedCount}/{projectTasks.length} tugas selesai
                    </span>
                    <strong>{remainingCount} tersisa</strong>
                  </div>
                  <div
                    className="project-progress-track"
                    role="progressbar"
                    aria-label={`Progres proyek ${project.name}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                  >
                    <span style={{ width: `${progress}%` }} />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {dialogProject !== undefined && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-dialog-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget)
              setDialogProject(undefined);
          }}
        >
          <form
            ref={formRef}
            className="task-modal project-dialog"
            onSubmit={submit}
          >
            <div className="modal-heading">
              <div>
                <span className="eyebrow">RUANG KERJA · PROYEK</span>
                <h2 id="project-dialog-title">
                  {dialogProject ? "Atur proyek." : "Beri ide ini ruang."}
                </h2>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Tutup"
                onClick={() => setDialogProject(undefined)}
              >
                <X size={19} />
              </button>
            </div>
            {dialogError && (
              <div className="error-banner" role="alert">
                {dialogError}
              </div>
            )}
            <label className="field-label" htmlFor="project-name">
              Nama proyek
            </label>
            <input
              id="project-name"
              value={draft.name}
              maxLength={100}
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
              required
            />
            <label className="field-label" htmlFor="project-description">
              Deskripsi <span>OPSIONAL</span>
            </label>
            <textarea
              id="project-description"
              rows={3}
              value={draft.description}
              onChange={(event) =>
                setDraft({ ...draft, description: event.target.value })
              }
            />
            <div className="form-grid">
              <div>
                <label className="field-label" htmlFor="project-target">
                  Target bulan
                </label>
                <input
                  id="project-target"
                  type="date"
                  value={draft.target_date ?? ""}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      target_date: event.target.value || null,
                    })
                  }
                />
              </div>
              <div>
                <label className="field-label" htmlFor="project-status">
                  Status
                </label>
                <select
                  id="project-status"
                  value={draft.status}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      status: event.target.value as ProjectStatus,
                    })
                  }
                >
                  {Object.entries(STATUS_LABELS).map(([status, label]) => (
                    <option key={status} value={status}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="button-quiet"
                onClick={() => setDialogProject(undefined)}
              >
                Batal
              </button>
              <button type="submit" className="button-primary" disabled={busy}>
                {busy ? "Menyimpan..." : "Simpan proyek"}
                <CheckCircle2 size={15} />
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
