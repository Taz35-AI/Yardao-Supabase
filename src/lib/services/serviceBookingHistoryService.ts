// src/lib/services/serviceBookingHistoryService.ts
// On-demand reads behind the Garage tab's reg search and History view. The
// live bookings context only holds the last 90 days, so anything older has to
// be asked for here. Read-only.
import { supabase } from '@/lib/supabaseClient'
import { toCamel } from '@/lib/dbMap'
import { mapBookingRow } from '@/contexts/ServiceBookingsContext'
import { regKey, regSearchPattern } from '@/utils/serviceBookings/regSearch'
import { LUNCH_REG, jobFromBooking, jobFromManual, newestFirst, type HistoryJob } from '@/utils/serviceBookings/jobHistory'
import type { ManualServiceHistoryDoc } from '@/types/vehicleServiceHistory'

// PostgREST returns at most 1000 rows per request.
const PAGE = 1000
/** A short search such as "AB" can match half the fleet; stop at one page. */
export const REG_SEARCH_LIMIT = PAGE

const manualJobs = (rows: unknown[] | null): HistoryJob[] =>
  (rows ?? []).map(row => jobFromManual(toCamel<ManualServiceHistoryDoc>(row as Record<string, unknown>)!))

export const serviceBookingHistoryService = {
  /** Every job, past and future, for registrations containing `search`. */
  async searchByReg(organizationId: string, search: string): Promise<{ jobs: HistoryJob[]; truncated: boolean }> {
    const key = regKey(search)
    if (!organizationId || !key) return { jobs: [], truncated: false }

    const [bookings, manual] = await Promise.all([
      supabase
        .from('service_bookings')
        .select('*')
        .eq('organization_id', organizationId)
        .filter('registration', 'imatch', regSearchPattern(search))
        .neq('status', 'cancelled')
        .order('date', { ascending: false })
        .limit(REG_SEARCH_LIMIT),
      supabase
        .from('vehicle_service_history')
        .select('*')
        .eq('organization_id', organizationId)
        .like('registration_key', `%${key}%`)
        .order('date', { ascending: false })
        .limit(REG_SEARCH_LIMIT),
    ])
    if (bookings.error) throw bookings.error
    if (manual.error) throw manual.error

    const jobs = (bookings.data ?? [])
      .map(mapBookingRow)
      .filter(b => !b.carriedForward && b.registration !== LUNCH_REG)
      .map(jobFromBooking)
      .concat(manualJobs(manual.data))
      .sort(newestFirst)
    return { jobs, truncated: (bookings.data ?? []).length >= REG_SEARCH_LIMIT }
  },

  /** Jobs from `from` (or the beginning) up to today, plus anything already
   *  completed ahead of its booked day. Newest first. */
  async getJobs(organizationId: string, from: string | null, today: string): Promise<HistoryJob[]> {
    if (!organizationId) return []

    const readBookings = async () => {
      const rows: unknown[] = []
      for (let offset = 0; ; offset += PAGE) {
        let query = supabase
          .from('service_bookings')
          .select('*')
          .eq('organization_id', organizationId)
          .or(`date.lte.${today},status.eq.completed`)
        if (from) query = query.gte('date', from)
        const { data, error } = await query
          .order('date', { ascending: false })
          .order('id', { ascending: true })
          .range(offset, offset + PAGE - 1)
        if (error) throw error
        rows.push(...(data ?? []))
        if (!data || data.length < PAGE) return rows
      }
    }
    const readManual = async () => {
      let query = supabase
        .from('vehicle_service_history')
        .select('*')
        .eq('organization_id', organizationId)
      if (from) query = query.gte('date', from)
      const { data, error } = await query.order('date', { ascending: false }).limit(PAGE)
      if (error) throw error
      return data
    }

    const [bookings, manual] = await Promise.all([readBookings(), readManual()])
    return bookings
      .map(mapBookingRow)
      .filter(b => !b.carriedForward)
      .map(jobFromBooking)
      .concat(manualJobs(manual))
      .sort(newestFirst)
  },
}
