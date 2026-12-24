// src/components/bodyshop/StaffActivityModal.tsx
// Staff activity breakdown for the last 10 days.
// Grouped by DAY (newest first), then by USER within each day.
// UI: Wide modal, dark brand header, white/light body for easy reading.

'use client'

import { useState, useEffect } from 'react'
import { X, Loader2, ChevronDown } from 'lucide-react'
import { supabase } from '@/lib/supabaseClient'
import { logger } from '@/lib/logger'
import { useT } from '@/lib/i18n'
import { FOCUS, INK, LINE, MUTED, Plate, formatHours, initials } from './ui'

// ─── Types ────────────────────────────────────────────────────────────────────

interface LogEntry {
  date: string
  hours: number
  registration: string
  notes?: string
  loggedBy: string
  loggedByName: string
}

interface UserDaySummary {
  userId: string
  name: string
  totalHours: number
  vehicles: { registration: string; hours: number; notes?: string }[]
}

interface DaySummary {
  date: string          // "YYYY-MM-DD"
  displayDate: string   // "Sat 05 Apr 2026"
  totalHours: number
  users: UserDaySummary[]
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDisplayDate(iso: string) {
  const d = new Date(iso + 'T00:00:00')
  const today = new Date().toISOString().split('T')[0]
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0]

  if (iso === today) return 'Today'
  if (iso === yesterday) return 'Yesterday'

  return d.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

// Solid avatar colours that read well on a white background
const AVATAR_COLOURS = [
  { bg: '#012619', text: '#b3f243' },
  { bg: '#025940', text: '#ffffff' },
  { bg: '#72A68E', text: '#012619' },
  { bg: '#b3f243', text: '#012619' },
]

// Build a stable colour index per userId across all days
function buildUserColourMap(days: DaySummary[]): Map<string, number> {
  const map = new Map<string, number>()
  let idx = 0
  for (const day of days) {
    for (const user of day.users) {
      if (!map.has(user.userId)) {
        map.set(user.userId, idx % AVATAR_COLOURS.length)
        idx++
      }
    }
  }
  return map
}

// ─── Day card ─────────────────────────────────────────────────────────────────

function DayCard({
  day,
  colourMap,
  defaultOpen,
}: {
  day: DaySummary
  colourMap: Map<string, number>
  defaultOpen: boolean
}) {
  const t = useT()
  const [open, setOpen] = useState(defaultOpen)

  return (
    <section className={`overflow-hidden rounded-xl border bg-white dark:bg-gray-800 ${LINE}`}>
      <button
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[#f3f7f5] dark:hover:bg-gray-700/60 ${FOCUS}`}
      >
        <ChevronDown className={`h-4 w-4 flex-shrink-0 transition-transform ${MUTED} ${open ? '' : '-rotate-90'}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className={`block text-[15px] font-semibold ${INK}`}>{day.displayDate === 'Today' ? t('bodyshop.staff.todayLabel') : day.displayDate === 'Yesterday' ? t('bodyshop.staff.yesterday') : day.displayDate}</span>
          <span className={`block text-[13px] ${MUTED}`}>
            {t(day.users.length === 1 ? 'bodyshop.staff.memberCountOne' : 'bodyshop.staff.memberCountMany', { count: day.users.length })}
          </span>
        </span>
        <span className={`flex-shrink-0 text-lg font-bold tabular-nums ${INK}`}>{formatHours(day.totalHours)}</span>
      </button>

      {open && day.users.map(user => {
        const colour = AVATAR_COLOURS[colourMap.get(user.userId) ?? 0]
        return (
          <div key={user.userId} className={`border-t px-4 py-3.5 ${LINE}`}>
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                style={{ backgroundColor: colour.bg, color: colour.text }}
              >
                {initials(user.name)}
              </span>
              <span className={`min-w-0 flex-1 truncate text-[15px] font-medium ${INK}`}>{user.name}</span>
              <span className={`text-[15px] font-semibold tabular-nums ${INK}`}>{formatHours(user.totalHours)}</span>
            </div>
            <ul className="mt-2.5 space-y-2 pl-11">
              {user.vehicles.map((v, i) => (
                <li key={i} className="flex items-center gap-3 text-sm">
                  <span className="w-24 flex-shrink-0"><Plate reg={v.registration} size="sm" /></span>
                  <span className={`w-16 flex-shrink-0 tabular-nums ${INK}`}>{formatHours(v.hours)}</span>
                  {v.notes && <span className={`min-w-0 truncate ${MUTED}`} title={v.notes}>{v.notes}</span>}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

// ─── Main modal ───────────────────────────────────────────────────────────────

interface StaffActivityModalProps {
  organizationId: string
  onClose: () => void
}

export function StaffActivityModal({ organizationId, onClose }: StaffActivityModalProps) {
  const t = useT()
  const [loading, setLoading] = useState(true)
  const [days, setDays] = useState<DaySummary[]>([])
  const [colourMap, setColourMap] = useState<Map<string, number>>(new Map())

  // Lock body scroll while open
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  useEffect(() => {
    async function load() {
      try {
        setLoading(true)

        // 1. Get all jobs for this org (used to map job_id → registration)
        const { data: jobsData, error: jobsError } = await supabase
          .from('bodyshop_jobs')
          .select('id, vehicle_registration')
          .eq('organization_id', organizationId)
        if (jobsError) throw jobsError

        const regByJobId = new Map<string, string>()
        for (const job of jobsData ?? []) {
          regByJobId.set(job.id as string, (job.vehicle_registration as string) || '—')
        }

        // 2. Cutoff = 10 days ago
        const cutoff = new Date()
        cutoff.setDate(cutoff.getDate() - 10)
        const cutoffISO = cutoff.toISOString().split('T')[0]

        // 3. Fetch all time entries for this org since the cutoff in one query
        //    (the timeEntries sub-collection is now the org-scoped
        //    bodyshop_time_entries table; registration comes from the job map).
        const { data: entriesData, error: entriesError } = await supabase
          .from('bodyshop_time_entries')
          .select('*')
          .eq('organization_id', organizationId)
          .gte('date', cutoffISO)
          .order('date', { ascending: true })
        if (entriesError) throw entriesError

        // 4. Map rows → LogEntry (resolving registration from the job map)
        const allEntries: LogEntry[] = (entriesData ?? []).map(e => ({
          date: e.date as string,
          hours: (e.hours as number) || 0,
          registration: regByJobId.get(e.job_id as string) || '—',
          notes: (e.notes as string) || '',
          // The mechanic who did the hours; older entries only know who logged them.
          loggedBy: e.mechanic_id ? `m:${e.mechanic_id}` : (e.logged_by as string) || 'unknown',
          loggedByName: (e.mechanic_id ? (e.mechanic_name as string) : (e.logged_by_name as string)) || 'Unknown',
        }))

        // 5. Group by date → user → vehicles
        const byDate = new Map<string, Map<string, UserDaySummary>>()

        for (const entry of allEntries) {
          if (!byDate.has(entry.date)) byDate.set(entry.date, new Map())
          const byUser = byDate.get(entry.date)!

          if (!byUser.has(entry.loggedBy)) {
            byUser.set(entry.loggedBy, {
              userId: entry.loggedBy,
              name: entry.loggedByName,
              totalHours: 0,
              vehicles: [],
            })
          }
          const userSummary = byUser.get(entry.loggedBy)!
          userSummary.totalHours += entry.hours
          userSummary.vehicles.push({
            registration: entry.registration,
            hours: entry.hours,
            notes: entry.notes,
          })
        }

        // 6. Sort newest day first; within each day sort users by hours desc
        const daySummaries: DaySummary[] = Array.from(byDate.entries())
          .sort(([a], [b]) => b.localeCompare(a))
          .map(([date, userMap]) => {
            const users = Array.from(userMap.values()).sort(
              (a, b) => b.totalHours - a.totalHours
            )
            return {
              date,
              displayDate: formatDisplayDate(date),
              totalHours: users.reduce((sum, u) => sum + u.totalHours, 0),
              users,
            }
          })

        setDays(daySummaries)
        setColourMap(buildUserColourMap(daySummaries))
      } catch (err) {
        logger.error('StaffActivityModal: load failed', err)
      } finally {
        setLoading(false)
      }
    }

    if (organizationId) load()
  }, [organizationId])

  const grandTotal = days.reduce((sum, d) => sum + d.totalHours, 0)

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="staff-activity-title"
        onClick={e => e.stopPropagation()}
        className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-2xl bg-[#f6f8f7] dark:bg-gray-900 sm:max-w-2xl sm:rounded-xl"
      >
        <header className="flex flex-shrink-0 items-center gap-4 bg-[#012619] px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 id="staff-activity-title" className="text-lg font-semibold text-white">{t('bodyshop.staff.title')}</h2>
            <p className="text-sm text-[#a9c4b8]">{t('bodyshop.staff.subtitle')}</p>
          </div>
          {!loading && grandTotal > 0 && (
            <p className="flex-shrink-0 text-sm text-[#a9c4b8]">
              <span className="text-2xl font-semibold tabular-nums text-white">{formatHours(grandTotal)}</span> {t('bodyshop.staff.total')}
            </p>
          )}
          <button
            onClick={onClose}
            aria-label={t('bodyshop.common.close')}
            className="-mr-2 inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-[#a9c4b8] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16">
              <Loader2 className="h-6 w-6 animate-spin text-[#025940] dark:text-[#72A68E]" />
              <p className={`text-sm ${MUTED}`}>{t('bodyshop.staff.loading')}</p>
            </div>
          ) : days.length === 0 ? (
            <p className={`py-16 text-center text-[15px] ${MUTED}`}>{t('bodyshop.staff.empty')}</p>
          ) : (
            days.map((day, i) => (
              <DayCard
                key={day.date}
                day={day}
                colourMap={colourMap}
                defaultOpen={i === 0}
              />
            ))
          )}
        </div>
      </div>
    </div>
  )
}