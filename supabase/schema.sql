create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(btrim(title)) > 0),
  notes text not null default '',
  due_date date,
  category text not null default 'Personal',
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  completed boolean not null default false,
  subtasks jsonb not null default '[]'::jsonb check (jsonb_typeof(subtasks) = 'array'),
  created_at timestamptz not null default now()
);

create index if not exists tasks_user_created_at_idx
  on public.tasks (user_id, created_at desc);

alter table public.tasks enable row level security;

drop policy if exists "Users can access their own tasks" on public.tasks;
create policy "Users can access their own tasks"
  on public.tasks
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'tasks'
  ) then
    alter publication supabase_realtime add table public.tasks;
  end if;
end
$$;

-- ============================================================================
-- Finance Manager Personal Module (mirrors supabase/migrations/20261125_finance_manager.sql)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.finance_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL,
  type varchar(20) NOT NULL CHECK (type IN ('cash','bank','credit_card','e_wallet')),
  opening_balance numeric(15,2) NOT NULL DEFAULT 0,
  color varchar(20) DEFAULT '#3B82F6',
  icon varchar(50) DEFAULT 'wallet',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id)
);

CREATE TABLE IF NOT EXISTS public.finance_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL,
  type varchar(20) NOT NULL CHECK (type IN ('income','expense')),
  icon varchar(50),
  color varchar(20),
  parent_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  FOREIGN KEY (user_id, parent_id) REFERENCES public.finance_categories(user_id, id)
);

CREATE TABLE IF NOT EXISTS public.finance_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  transfer_account_id uuid,
  category_id uuid,
  amount numeric(15,2) NOT NULL,
  type varchar(20) NOT NULL CHECK (type IN ('income','expense','transfer','adjustment')),
  status varchar(20) NOT NULL DEFAULT 'cleared'
    CHECK (status IN ('pending','cleared','reconciled')),
  reference_no varchar(100),
  transaction_date timestamptz NOT NULL DEFAULT now(),
  title varchar(255) NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (type = 'adjustment' OR amount >= 0),
  CHECK ((type = 'transfer' AND transfer_account_id IS NOT NULL AND transfer_account_id <> account_id)
      OR (type <> 'transfer' AND transfer_account_id IS NULL)),
  FOREIGN KEY (user_id, account_id) REFERENCES public.finance_accounts(user_id, id),
  FOREIGN KEY (user_id, transfer_account_id) REFERENCES public.finance_accounts(user_id, id),
  FOREIGN KEY (user_id, category_id) REFERENCES public.finance_categories(user_id, id)
);

CREATE TABLE IF NOT EXISTS public.finance_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id uuid NOT NULL,
  limit_amount numeric(15,2) NOT NULL CHECK (limit_amount >= 0),
  month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  year integer NOT NULL CHECK (year >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, category_id, month, year),
  FOREIGN KEY (user_id, category_id) REFERENCES public.finance_categories(user_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.finance_recurring_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  category_id uuid,
  amount numeric(15,2) NOT NULL CHECK (amount >= 0),
  type varchar(20) NOT NULL CHECK (type IN ('income','expense')),
  title varchar(255) NOT NULL,
  frequency varchar(20) NOT NULL CHECK (frequency IN ('daily','weekly','monthly','yearly')),
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  next_due_date date NOT NULL,
  last_processed_date date,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, account_id) REFERENCES public.finance_accounts(user_id, id),
  FOREIGN KEY (user_id, category_id) REFERENCES public.finance_categories(user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_finance_accounts_owner ON public.finance_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_finance_categories_owner ON public.finance_categories(user_id, type);
CREATE INDEX IF NOT EXISTS idx_finance_transactions_owner_date ON public.finance_transactions(user_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_finance_transactions_account ON public.finance_transactions(user_id, account_id);
CREATE INDEX IF NOT EXISTS idx_finance_budgets_period ON public.finance_budgets(user_id, year, month);
CREATE INDEX IF NOT EXISTS idx_finance_recurring_due ON public.finance_recurring_transactions(user_id, next_due_date)
  WHERE is_active = true;

ALTER TABLE public.finance_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_recurring_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can access their own finance_accounts" ON public.finance_accounts;
CREATE POLICY "Users can access their own finance_accounts"
  ON public.finance_accounts FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can access their own finance_categories" ON public.finance_categories;
CREATE POLICY "Users can access their own finance_categories"
  ON public.finance_categories FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can access their own finance_transactions" ON public.finance_transactions;
CREATE POLICY "Users can access their own finance_transactions"
  ON public.finance_transactions FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can access their own finance_budgets" ON public.finance_budgets;
CREATE POLICY "Users can access their own finance_budgets"
  ON public.finance_budgets FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can access their own finance_recurring_transactions" ON public.finance_recurring_transactions;
CREATE POLICY "Users can access their own finance_recurring_transactions"
  ON public.finance_recurring_transactions FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- Habit Tracker (mirrors supabase/migrations/20261203_habit_tracker.sql)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.habits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  description text NOT NULL DEFAULT '',
  kind text NOT NULL CHECK (kind IN ('check', 'count', 'time_of_day')),
  target_value numeric,
  min_value numeric,
  target_time time,
  days_of_week smallint[] NOT NULL DEFAULT ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[],
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  CHECK (
    cardinality(days_of_week) > 0
    AND days_of_week <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]
  ),
  CHECK (
    (kind = 'check' AND target_value IS NULL AND min_value IS NULL AND target_time IS NULL)
    OR (
      kind = 'count'
      AND target_value IS NOT NULL
      AND target_value > 0
      AND (min_value IS NULL OR (min_value > 0 AND min_value <= target_value))
      AND target_time IS NULL
    )
    OR (
      kind = 'time_of_day'
      AND target_value IS NULL
      AND min_value IS NULL
      AND target_time IS NOT NULL
    )
  )
);

CREATE TABLE IF NOT EXISTS public.habit_logs (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  habit_id uuid NOT NULL,
  log_date date NOT NULL,
  value numeric,
  time_of_day time,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (habit_id, log_date),
  FOREIGN KEY (user_id, habit_id)
    REFERENCES public.habits(user_id, id) ON DELETE CASCADE,
  CHECK (value IS NULL OR value >= 0)
);

CREATE INDEX IF NOT EXISTS idx_habits_owner_active
  ON public.habits(user_id, archived_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_habit_logs_owner_date
  ON public.habit_logs(user_id, log_date DESC);

ALTER TABLE public.habits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.habit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can access their own habits" ON public.habits;
CREATE POLICY "Users can access their own habits"
  ON public.habits FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can access their own habit_logs" ON public.habit_logs;
CREATE POLICY "Users can access their own habit_logs"
  ON public.habit_logs FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.habit_tracker_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_habits_updated_at ON public.habits;
CREATE TRIGGER trg_habits_updated_at
  BEFORE UPDATE ON public.habits
  FOR EACH ROW EXECUTE FUNCTION public.habit_tracker_set_updated_at();

DROP TRIGGER IF EXISTS trg_habit_logs_updated_at ON public.habit_logs;
CREATE TRIGGER trg_habit_logs_updated_at
  BEFORE UPDATE ON public.habit_logs
  FOR EACH ROW EXECUTE FUNCTION public.habit_tracker_set_updated_at();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'habits'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.habits;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'habit_logs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.habit_logs;
  END IF;
END
$$;

-- ============================================================================
-- Private daily diary entries (mirrors
-- supabase/migrations/20261205_diary_entries.sql)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.diary_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid()
    REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  content text NOT NULL DEFAULT ''
    CHECK (char_length(content) <= 50000),
  mood smallint CHECK (mood BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, entry_date)
);

CREATE INDEX IF NOT EXISTS idx_diary_entries_owner_date
  ON public.diary_entries(user_id, entry_date DESC);

ALTER TABLE public.diary_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can access their own diary_entries"
  ON public.diary_entries;
CREATE POLICY "Users can access their own diary_entries"
  ON public.diary_entries FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.diary_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_diary_entries_updated_at
  ON public.diary_entries;
CREATE TRIGGER trg_diary_entries_updated_at
  BEFORE UPDATE ON public.diary_entries
  FOR EACH ROW EXECUTE FUNCTION public.diary_set_updated_at();

DROP FUNCTION IF EXISTS public.diary_entry_meta(date, date);
CREATE FUNCTION public.diary_entry_meta(
  p_range_start date,
  p_range_end date
)
RETURNS TABLE (
  entry_date date,
  mood smallint,
  content_length integer,
  word_count integer,
  excerpt text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT
    d.entry_date,
    d.mood,
    char_length(d.content),
    CASE
      WHEN char_length(btrim(d.content)) = 0 THEN 0
      ELSE cardinality(regexp_split_to_array(btrim(d.content), E'\\s+'))
    END,
    left(d.content, 180)
  FROM public.diary_entries AS d
  WHERE d.user_id = auth.uid()
    AND d.entry_date BETWEEN p_range_start AND p_range_end
    AND (
      char_length(btrim(d.content)) > 0
      OR d.mood IS NOT NULL
    )
  ORDER BY d.entry_date DESC;
$$;

DROP FUNCTION IF EXISTS public.diary_search_entries(text);
CREATE FUNCTION public.diary_search_entries(
  p_pattern text,
  p_query text
)
RETURNS TABLE (
  entry_date date,
  mood smallint,
  content_length integer,
  word_count integer,
  excerpt text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT
    d.entry_date,
    d.mood,
    char_length(d.content),
    CASE
      WHEN char_length(btrim(d.content)) = 0 THEN 0
      ELSE cardinality(regexp_split_to_array(btrim(d.content), E'\\s+'))
    END,
    substring(
      d.content
      FROM greatest(1, position(lower(p_query) IN lower(d.content)) - 80)
      FOR 240
    )
  FROM public.diary_entries AS d
  WHERE d.user_id = auth.uid()
    AND char_length(btrim(d.content)) > 0
    AND d.content ILIKE p_pattern ESCAPE E'\\'
  ORDER BY d.entry_date DESC
  LIMIT 50;
$$;

REVOKE ALL ON FUNCTION public.diary_entry_meta(date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.diary_search_entries(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.diary_entry_meta(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.diary_search_entries(text, text) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'diary_entries'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.diary_entries;
  END IF;
END
$$;

-- ============================================================================
-- Task completion timestamps and Projects (mirrors
-- supabase/migrations/20261204_task_completion_and_projects.sql)
-- ============================================================================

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
