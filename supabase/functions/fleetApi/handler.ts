// supabase/functions/fleetApi/handler.ts
// The fleet API's request handling, kept free of Deno-only imports so it can be
// exercised outside the edge runtime. index.ts wires it to Deno.serve with a
// service-role Supabase client.

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-api-key, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'no-store',
}

const reply = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...HEADERS, 'Content-Type': 'application/json' },
  })

const PAGE = 1000 // PostgREST returns at most 1000 rows per request

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The key from `x-api-key`, or from `Authorization: Bearer <key>`. */
function readKey(req: Request): string {
  const direct = (req.headers.get('x-api-key') ?? '').trim()
  if (direct) return direct
  const auth = (req.headers.get('authorization') ?? '').trim()
  return /^bearer\s+/i.test(auth) ? auth.replace(/^bearer\s+/i, '').trim() : ''
}

const isoDay = (v: unknown): string | null => {
  const s = String(v ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}

/** Expected defleet date: the explicit date, else acquired + rental term (weeks). */
function defleetDue(v: Record<string, unknown>): string | null {
  const explicit = isoDay(v.defleet_due_date)
  if (explicit) return explicit
  const start = isoDay(v.date_acquired)
  const weeks = Number(v.rental_term_weeks)
  if (!start || !weeks || weeks <= 0) return null
  const d = new Date(start + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + weeks * 7)
  return d.toISOString().slice(0, 10)
}

/**
 * GET → every ACTIVE (not defleeted) vehicle of the organisation the key belongs
 * to, read live from the database.
 *
 *   ?fields=registration,make,model   optional — return only these fields
 *
 * `admin` is a service-role Supabase client (bypasses RLS), so the organisation
 * filter below is the only thing scoping the data: it always comes from the key.
 */
// deno-lint-ignore no-explicit-any
export async function handleFleetRequest(req: Request, admin: any): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: HEADERS })
  if (req.method !== 'GET') return reply({ error: 'Method not allowed. Use GET.' }, 405)

  // ── Who is calling ────────────────────────────────────────────────────────
  const key = readKey(req)
  if (!key) {
    return reply({ error: 'Missing API key. Send it in the "x-api-key" header.' }, 401)
  }
  const { data: keyRow, error: keyErr } = await admin
    .from('api_keys')
    .select('id, organization_id')
    .eq('key_hash', await sha256Hex(key))
    .is('revoked_at', null)
    .maybeSingle()
  if (keyErr) {
    console.error('fleetApi: key lookup failed:', keyErr.message)
    return reply({ error: 'Could not check the API key. Please try again.' }, 500)
  }
  if (!keyRow) return reply({ error: 'Invalid or revoked API key.' }, 401)
  const orgId: string = keyRow.organization_id

  // ── Active vehicles (paged past the 1000-row cap) ─────────────────────────
  // deno-lint-ignore no-explicit-any
  const vehicles: Record<string, any>[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from('vehicles')
      .select('*')
      .eq('organization_id', orgId)
      .eq('is_defleeted', false)
      .order('registration', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) {
      console.error('fleetApi: vehicles query failed:', error.message)
      return reply({ error: 'Could not load the vehicles. Please try again.' }, 500)
    }
    vehicles.push(...(data ?? []))
    if (!data || data.length < PAGE) break
  }

  // ── Supplier rental rate per vehicle (its own table) ──────────────────────
  const rates = new Map<string, { amount: number; period: string }>()
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from('vehicle_rental_rates')
      .select('vehicle_id, amount, period')
      .eq('organization_id', orgId)
      .order('vehicle_id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) {
      // The rates table is optional (migration 0071) — vehicles still go out.
      console.error('fleetApi: rental rates query failed:', error.message)
      break
    }
    for (const r of data ?? []) rates.set(r.vehicle_id, { amount: Number(r.amount), period: r.period })
    if (!data || data.length < PAGE) break
  }

  // registration / make / model lead each record; every other column follows.
  let out = vehicles.map((v) => {
    const { registration, make, model, ...rest } = v
    const rate = rates.get(v.id)
    return {
      registration,
      make,
      model,
      ...rest,
      defleet_due: defleetDue(v),
      rental_rate_amount: rate ? rate.amount : null,
      rental_rate_period: rate ? rate.period : null,
    }
  })

  // ── Optional ?fields= ─────────────────────────────────────────────────────
  const wanted = (new URL(req.url).searchParams.get('fields') ?? '')
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean)
  if (wanted.length > 0 && out.length > 0) {
    const known = new Set(Object.keys(out[0]))
    const unknown = wanted.filter((f) => !known.has(f))
    if (unknown.length > 0) {
      return reply({ error: `Unknown field(s): ${unknown.join(', ')}`, available_fields: [...known] }, 400)
    }
    // deno-lint-ignore no-explicit-any
    out = out.map((v: Record<string, any>) => Object.fromEntries(wanted.map((f) => [f, v[f]]))) as typeof out
  }

  // Best-effort "last used" stamp — never fails the request.
  try {
    await admin.from('api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', keyRow.id)
  } catch (e) {
    console.error('fleetApi: last_used_at update failed:', (e as Error)?.message)
  }

  return reply({
    organization_id: orgId,
    generated_at: new Date().toISOString(),
    count: out.length,
    vehicles: out,
  })
}
