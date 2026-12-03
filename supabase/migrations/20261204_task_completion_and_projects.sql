ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL CHECK (length(btrim(name)) > 0),
  description text NOT NULL DEFAULT '',
  status varchar(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'done', 'archived')),
  target_date date,
  color varchar(20),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id)
);

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS project_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tasks_user_project_id_fkey'
      AND conrelid = 'public.tasks'::regclass
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_user_project_id_fkey
      FOREIGN KEY (user_id, project_id)
      REFERENCES public.projects(user_id, id)
      ON DELETE SET NULL (project_id);
  END IF;
END
$$;

-- Approximation only: historical completion time was not recorded.
UPDATE public.tasks
SET completed_at = COALESCE(due_date::timestamp, created_at)
WHERE completed = true AND completed_at IS NULL;

CREATE INDEX IF NOT EXISTS tasks_user_completed_at_idx
  ON public.tasks (user_id, completed_at DESC)
  WHERE completed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS tasks_user_project_id_idx
  ON public.tasks (user_id, project_id);
CREATE INDEX IF NOT EXISTS projects_user_created_at_idx
  ON public.projects (user_id, created_at DESC);

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can access their own projects" ON public.projects;
CREATE POLICY "Users can access their own projects"
  ON public.projects FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.set_task_completed_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.completed_at := CASE WHEN NEW.completed THEN now() ELSE NULL END;
  ELSIF NEW.completed IS DISTINCT FROM OLD.completed THEN
    NEW.completed_at := CASE WHEN NEW.completed THEN now() ELSE NULL END;
  ELSE
    NEW.completed_at := OLD.completed_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_set_completed_at ON public.tasks;
CREATE TRIGGER trg_tasks_set_completed_at
  BEFORE INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_task_completed_at();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'projects'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.projects;
  END IF;
END
$$;
