ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS ac_code text;

DO $$
DECLARE
  account_row record;
  candidate text;
BEGIN
  FOR account_row IN
    SELECT id FROM public.users
    WHERE ac_code IS NULL OR btrim(ac_code) = ''
  LOOP
    LOOP
      candidate := 'AC-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.users WHERE ac_code = candidate);
    END LOOP;
    UPDATE public.users SET ac_code = candidate WHERE id = account_row.id;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS users_ac_code_unique
  ON public.users (ac_code);
