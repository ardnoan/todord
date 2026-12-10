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
