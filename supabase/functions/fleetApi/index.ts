// supabase/functions/fleetApi/index.ts
// Read-only fleet API for external apps: returns an organisation's ACTIVE
// (not defleeted) fleet vehicles as JSON, live from the database.
//
//   GET https://<project>.supabase.co/functions/v1/fleetApi
//   x-api-key: <key>                    (or  Authorization: Bearer <key>)
//   ?fields=registration,make,model     optional — only these fields
//
// Keys live in public.api_keys (migration 0074), one organisation per key, and
// are stored hashed. The key decides which organisation's vehicles come back.
//
// Deploy with --no-verify-jwt: callers authenticate with their API key, not a
// Supabase JWT.
//   supabase functions deploy fleetApi --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { handleFleetRequest } from './handler.ts'

Deno.serve((req) => {
  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  )
  return handleFleetRequest(req, admin).catch((e) => {
    console.error('fleetApi: unhandled error:', (e as Error)?.message ?? e)
    return new Response(JSON.stringify({ error: 'Something went wrong. Please try again.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    })
  })
})
