-- 0074_fleet_api_keys.sql  (Fleet API — keys for external apps)
-- ============================================================================
-- Keys for the read-only fleet API (edge function `fleetApi`), which lets an
-- external app pull an organisation's ACTIVE fleet vehicles as JSON.
--
--   • One row per key, tied to ONE organisation. The function only ever returns
--     that organisation's vehicles.
--   • Only the SHA-256 hash of the key is stored — the key itself is shown once,
--     when it is created, and cannot be recovered afterwards.
--   • Revoke a key by setting revoked_at; other keys keep working.
--   • RLS is on with NO policies: the table is invisible to the app and to
--     signed-in users. Only the edge function (service role) and the SQL editor
--     can read it.
-- Additive + re-runnable.
-- ============================================================================

create table if not exists public.api_keys (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name            text not null,            -- who/what the key is for
  key_hash        text not null unique,     -- sha256(key) as hex
  key_prefix      text,                     -- first characters, to tell keys apart
  created_at      timestamptz not null default now(),
  last_used_at    timestamptz,
  revoked_at      timestamptz
);

create index if not exists api_keys_org_idx on public.api_keys(organization_id);

alter table public.api_keys enable row level security;
