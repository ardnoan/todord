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
