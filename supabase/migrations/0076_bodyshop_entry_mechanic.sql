-- ============================================================================
-- 0076_bodyshop_entry_mechanic.sql
-- Bodyshop: record WHICH MECHANIC did the hours on each time entry.
--
-- Until now an entry only stored who typed it in (logged_by). The board now
-- asks, at every stage move, who worked the stage just finished and who takes
-- the next one, so a finished job shows every mechanic's hours per stage.
--
-- Both columns are optional. Entries saved before this migration keep them
-- empty and the app shows the person who logged them instead.
-- Adding nullable columns is safe for the app version already live.
-- Safe to run more than once.
-- ============================================================================

alter table public.bodyshop_time_entries
  add column if not exists mechanic_id   text,
  add column if not exists mechanic_name text;

-- Result: should return 2.
select count(*) as new_columns
from information_schema.columns
where table_schema = 'public'
  and table_name = 'bodyshop_time_entries'
  and column_name in ('mechanic_id', 'mechanic_name');
