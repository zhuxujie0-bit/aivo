-- Public media API: extend the existing poster job ledger to durable video jobs.
-- Runtime startup applies the same backward-compatible check for ECS deployments;
-- this migration keeps Supabase-managed environments in sync.
DO $$
DECLARE operation_constraint TEXT;
BEGIN
  SELECT conname INTO operation_constraint
    FROM pg_constraint
   WHERE conrelid = 'public_media_jobs'::regclass
     AND contype = 'c'
     AND pg_get_constraintdef(oid) ILIKE '%operation%'
   LIMIT 1;
  IF operation_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public_media_jobs DROP CONSTRAINT %I', operation_constraint);
  END IF;
  ALTER TABLE public_media_jobs
    ADD CONSTRAINT ck_public_media_jobs_operation
    CHECK (operation IN ('poster', 'image-to-video', 'marketing-video', 'storyboard'));
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;
