-- ============================================================================
-- 0077_bodyshop_job_photos.sql
-- Bodyshop: photos and a damage diagram on each job.
--
--   photos        JobPhoto[] = [{ id, url, createdBy, createdByName, createdAt }],
--                 up to 25 per job (enforced by the app). The files go to the
--                 existing `damage-photos` Storage bucket; this column holds
--                 links only. Never store image data here.
--   diagram_type  which vehicle drawing to show, and
--   damage_pins   the marks on it. Used ONLY for vehicles that are not in the
--                 fleet: a fleet vehicle keeps its own diagram and marks on
--                 public.vehicles, shared with the Fleet and Yard pages.
--
-- Covered by the existing org-wide RLS policy on bodyshop_jobs.
-- Adding these columns is safe for the app version already live.
-- Safe to run more than once.
-- ============================================================================

alter table public.bodyshop_jobs
  add column if not exists photos       jsonb not null default '[]'::jsonb,
  add column if not exists diagram_type text,
  add column if not exists damage_pins  jsonb not null default '[]'::jsonb;

-- Result: new_columns should be 3 and photo_bucket should be 1.
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'bodyshop_jobs'
      and column_name in ('photos', 'diagram_type', 'damage_pins')) as new_columns,
  (select count(*) from storage.buckets where id = 'damage-photos') as photo_bucket;
