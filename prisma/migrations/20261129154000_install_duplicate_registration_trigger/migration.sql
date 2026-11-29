-- Install trg_prevent_duplicate_event_registration idempotently if missing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'SubmittedTransaction'
      AND t.tgname = 'trg_prevent_duplicate_event_registration'
      AND NOT t.tgisinternal
  ) THEN
    CREATE TRIGGER "trg_prevent_duplicate_event_registration"
      BEFORE INSERT ON public."SubmittedTransaction"
      FOR EACH ROW
      EXECUTE FUNCTION public.prevent_duplicate_event_registration();
  END IF;
END $$;
