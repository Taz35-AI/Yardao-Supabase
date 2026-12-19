-- ============================================================================
-- 0075_bodyshop_polish_and_notes.sql
-- Bodyshop kanban:
--   1. new stage 'polish' (between paint and finishing)
--   2. notes on each job, readable by everyone in the organisation
--
-- Safe to run more than once.
-- ============================================================================

-- 1. Stage CHECK constraints: drop whatever stage check exists on the two
--    tables (the original ones were created inline, so their names are the
--    Postgres defaults), then add them back with 'polish' allowed.
do $$
declare
  c record;
begin
  for c in
    select con.conname, rel.relname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace n on n.oid = rel.relnamespace
    where n.nspname = 'public'
      and rel.relname in ('bodyshop_jobs', 'bodyshop_time_entries')
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%stage%'
      and pg_get_constraintdef(con.oid) ilike '%finishing%'
  loop
    execute format('alter table public.%I drop constraint %I', c.relname, c.conname);
  end loop;
end $$;

alter table public.bodyshop_jobs
  add constraint bodyshop_jobs_stage_check
  check (stage in ('queued', 'prep', 'paint', 'polish', 'finishing'));

alter table public.bodyshop_time_entries
  add constraint bodyshop_time_entries_stage_check
  check (stage in ('queued', 'prep', 'paint', 'polish', 'finishing'));

alter table public.bodyshop_jobs
  alter column stage_hours
  set default '{"queued":0,"prep":0,"paint":0,"polish":0,"finishing":0}'::jsonb;

-- 2. Notes: JobNote[] = [{ id, text, createdBy, createdByName, createdAt }].
--    Covered by the existing org-wide RLS policy on bodyshop_jobs, so every
--    user in the organisation can read and add them.
alter table public.bodyshop_jobs
  add column if not exists notes jsonb not null default '[]'::jsonb;

-- Result: both stage checks should list 'polish', and notes_column should be 1.
select
  (select pg_get_constraintdef(oid) from pg_constraint where conname = 'bodyshop_jobs_stage_check') as jobs_stage_check,
  (select pg_get_constraintdef(oid) from pg_constraint where conname = 'bodyshop_time_entries_stage_check') as entries_stage_check,
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'bodyshop_jobs' and column_name = 'notes') as notes_column;
