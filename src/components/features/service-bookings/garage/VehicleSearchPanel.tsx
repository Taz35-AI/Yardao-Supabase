// src/components/features/service-bookings/garage/VehicleSearchPanel.tsx
// What the reg search box opens: one vehicle with its whole job history, or a
// short list of vehicles to choose from when the typed text matches several.
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ChevronRight, Loader2, Plus } from 'lucide-react'
import { useLang, useT, localizeWorkRequired } from '@/lib/i18n'
import { logger } from '@/lib/logger'
import type { Vehicle } from '@/lib/firestore'
import type { ServiceBooking } from '@/types/serviceBookings'
import { serviceBookingHistoryService } from '@/lib/services/serviceBookingHistoryService'
import { regKey } from '@/utils/serviceBookings/regSearch'
import {
  JOB_TYPES, isClosed, isGarageEntry, parseDateStr, toDateStr,
  type HistoryJob, type JobType,
} from '@/utils/serviceBookings/jobHistory'
import { JobRow } from './JobRow'
import {
  BTN_PRIMARY, Chip, EmptyState, FOCUS, PANEL, Plate, ROW_LIST, pill, useGarageT, useJobCount,
} from './shared'

const MAX_VEHICLES = 30
const SEARCH_DELAY_MS = 250

export interface PrefillVehicle {
  registration: string
  make: string
  model: string
  isCustomVehicle: boolean
  customerName: string
  customerPhone: string
  customerEmail: string
}

interface VehicleMatch {
  key: string
  registration: string
  make: string
  model: string
  inFleet: boolean
  jobs: HistoryJob[]
}

interface VehicleSearchPanelProps {
  search: string
  organizationId: string | null
  vehicles: Vehicle[]
  /** Live bookings; a new list means something changed, so search again. */
  bookings: ServiceBooking[]
  bayNames?: string[]
  onOpenBooking: (booking: ServiceBooking) => void
  onOpenDay: (date: string) => void
  /** Omit to hide "Book this vehicle". */
  onBook?: (vehicle: PrefillVehicle) => void
}

function groupByVehicle(jobs: HistoryJob[], vehicles: Vehicle[], key: string): VehicleMatch[] {
  const map = new Map<string, VehicleMatch>()
  for (const v of vehicles) {
    const k = regKey(v.registration)
    if (!k.includes(key)) continue
    map.set(k, { key: k, registration: v.registration, make: v.make || '', model: v.model || '', inFleet: true, jobs: [] })
  }
  for (const job of jobs) {
    const k = regKey(job.registration)
    let match = map.get(k)
    if (!match) {
      match = { key: k, registration: job.registration, make: '', model: '', inFleet: false, jobs: [] }
      map.set(k, match)
    }
    match.make ||= job.make
    match.model ||= job.model
    match.jobs.push(job)
  }
  // The exact reg first, then whoever was in most recently.
  return [...map.values()].sort((a, b) =>
    Number(b.key === key) - Number(a.key === key) ||
    (b.jobs[0]?.date || '').localeCompare(a.jobs[0]?.date || '') ||
    a.key.localeCompare(b.key))
}

const longDate = (value: string, locale: string) =>
  parseDateStr(value).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })

export function VehicleSearchPanel({
  search, organizationId, vehicles, bookings, bayNames, onOpenBooking, onOpenDay, onBook,
}: VehicleSearchPanelProps) {
  const g = useGarageT()
  const jobCount = useJobCount()
  const { locale } = useLang()
  const key = regKey(search)
  const [result, setResult] = useState<{ key: string; jobs: HistoryJob[]; truncated: boolean } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => { setPicked(null) }, [key])

  useEffect(() => {
    if (!organizationId || !key) return
    let current = true
    const timer = setTimeout(async () => {
      try {
        const found = await serviceBookingHistoryService.searchByReg(organizationId, key)
        if (!current) return
        setResult({ key, ...found })
        setFailed(false)
      } catch (err) {
        logger.error('Garage reg search failed:', err)
        if (current) setFailed(true)
      }
    }, SEARCH_DELAY_MS)
    return () => { current = false; clearTimeout(timer) }
  }, [organizationId, key, bookings, attempt])

  const matches = useMemo(
    () => (result?.key === key ? groupByVehicle(result.jobs, vehicles, key) : null),
    [result, vehicles, key],
  )

  if (failed) {
    return (
      <div className={PANEL}>
        <EmptyState title={g('loadFailed')} hint={g('loadFailedHint')}>
          <button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1) }} className={BTN_PRIMARY}>
            {g('tryAgain')}
          </button>
        </EmptyState>
      </div>
    )
  }
  if (!matches) {
    return (
      <div className={`${PANEL} flex items-center justify-center gap-2 py-16 text-sm text-[#5b6f65] dark:text-gray-400`} role="status">
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {g('searching')}
      </div>
    )
  }
  if (matches.length === 0) {
    return <div className={PANEL}><EmptyState title={g('noMatch', { reg: key })} hint={g('noMatchHint')} /></div>
  }

  const selected =
    matches.find(m => m.key === picked) ??
    (matches.length === 1 || matches[0].key === key ? matches[0] : null)

  if (selected) {
    return (
      <VehicleHistory
        key={selected.key}
        vehicle={selected}
        bookings={bookings}
        bayNames={bayNames}
        onBack={picked && matches.length > 1 ? () => setPicked(null) : undefined}
        onOpenBooking={onOpenBooking}
        onOpenDay={onOpenDay}
        onBook={onBook}
      />
    )
  }

  return (
    <section className={`${PANEL} overflow-hidden`}>
      <h2 className="px-4 sm:px-5 py-4 text-base font-bold text-[#012619] dark:text-white">
        {g('vehiclesFound', { count: matches.length })}
      </h2>
      <ul className={ROW_LIST}>
        {matches.slice(0, MAX_VEHICLES).map(m => {
          const last = m.jobs.find(j => j.status === 'completed')
          return (
            <li key={m.key}>
              <button type="button" onClick={() => setPicked(m.key)}
                className={`w-full flex items-center gap-3 sm:gap-4 px-4 sm:px-5 py-3 text-left hover:bg-[#f6f9f7] dark:hover:bg-gray-700/40 transition-colors ${FOCUS}`}>
                <span className="min-w-[112px] flex-shrink-0"><Plate reg={m.registration} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-[#012619] dark:text-white">
                    {[m.make, m.model].filter(Boolean).join(' ') || g('vehicle')}
                  </span>
                  <span className="block text-[13px] text-[#5b6f65] dark:text-gray-400">
                    {m.jobs.length === 0 ? g('noJobs') : jobCount(m.jobs.length)}
                    {last && ` · ${g('lastDone', { date: longDate(last.date, locale) })}`}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 flex-shrink-0 text-[#8a9e94]" aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>
      {(matches.length > MAX_VEHICLES || result!.truncated) && (
        <p className="px-4 sm:px-5 py-3 text-sm text-[#5b6f65] dark:text-gray-400 border-t border-[#e8eeeb] dark:border-gray-700">
          {g('typeMore')}
        </p>
      )}
    </section>
  )
}

function VehicleHistory({
  vehicle, bookings, bayNames, onBack, onOpenBooking, onOpenDay, onBook,
}: {
  vehicle: VehicleMatch
  bookings: ServiceBooking[]
  bayNames?: string[]
  onBack?: () => void
  onOpenBooking: (booking: ServiceBooking) => void
  onOpenDay: (date: string) => void
  onBook?: (vehicle: PrefillVehicle) => void
}) {
  const t = useT()
  const g = useGarageT()
  const jobCount = useJobCount()
  const { locale } = useLang()
  const [type, setType] = useState<JobType | 'all'>('all')

  const today = toDateStr(new Date())
  const { jobs } = vehicle // newest first
  const isAhead = (j: HistoryJob) => !isClosed(j.status) && j.date >= today
  const booked = jobs.filter(isAhead).reverse()
  const past = jobs.filter(j => !isAhead(j))
  const done = past.filter(j => j.status === 'completed')
  const lastService = done.find(j => j.types.includes('service'))
  const lastMileage = done.find(j => j.mileage !== undefined)
  const next = booked[0]
  const types = JOB_TYPES.filter(k => past.some(j => j.types.includes(k)))
  const shown = type === 'all' ? past : past.filter(j => j.types.includes(type))

  const atGarage = bookings.find(b => isGarageEntry(b) && regKey(b.registration) === vehicle.key)
  const garageName = atGarage?.externalProvider?.garageName

  const facts = [
    { label: g('lastService'), value: lastService && longDate(lastService.date, locale) },
    {
      label: g('lastMileage'),
      value: lastMileage && g('miles', { count: lastMileage.mileage!.toLocaleString(locale) }),
      sub: lastMileage && longDate(lastMileage.date, locale),
    },
    {
      label: g('nextBooking'),
      value: next && longDate(next.date, locale),
      sub: next && localizeWorkRequired(t, next.works, t('serviceBookings.workFallback.service')),
    },
  ]

  const handleBook = () => {
    // Carry over the contact from the most recent job that has one.
    const contact = jobs.find(j => j.booking?.customerName || j.booking?.customerPhone)?.booking
    onBook?.({
      registration: vehicle.registration,
      make: vehicle.make,
      model: vehicle.model,
      isCustomVehicle: !vehicle.inFleet,
      customerName: contact?.customerName || '',
      customerPhone: contact?.customerPhone || '',
      customerEmail: contact?.customerEmail || '',
    })
  }

  const row = (j: HistoryJob) => (
    <JobRow key={j.key} job={j} within="vehicle" bayNames={bayNames} onOpen={onOpenBooking} onOpenDay={onOpenDay} />
  )

  return (
    <section className={`${PANEL} overflow-hidden`}>
      <div className="px-4 sm:px-5 py-5">
        {onBack && (
          <button type="button" onClick={onBack}
            className={`mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#025940] dark:text-[#72A68E] hover:underline rounded ${FOCUS}`}>
            <ArrowLeft className="w-4 h-4" aria-hidden /> {g('allMatches')}
          </button>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Plate reg={vehicle.registration} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold leading-tight text-[#012619] dark:text-white">
              {[vehicle.make, vehicle.model].filter(Boolean).join(' ') || g('vehicle')}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-[#5b6f65] dark:text-gray-400">
              {jobs.length === 0 ? g('noJobs') : jobCount(jobs.length)}
              {!vehicle.inFleet && <Chip tone="grey">{g('notInFleet')}</Chip>}
              {atGarage && <Chip tone="purple">{garageName ? g('nowAt', { garage: garageName }) : g('whereExternal')}</Chip>}
            </div>
          </div>
          {onBook && (
            <button type="button" onClick={handleBook} className={BTN_PRIMARY}>
              <Plus className="w-4 h-4" aria-hidden /> {g('bookVehicle')}
            </button>
          )}
        </div>

        <dl className="mt-5 grid grid-cols-1 sm:grid-cols-3 rounded-xl bg-[#f3f7f5] dark:bg-gray-900/40 divide-y sm:divide-y-0 sm:divide-x divide-[#dfe7e3] dark:divide-gray-700">
          {facts.map(f => (
            <div key={f.label} className="flex sm:block items-baseline justify-between gap-3 px-4 py-3 min-w-0">
              <dt className="flex-shrink-0 text-[13px] text-[#5b6f65] dark:text-gray-400">{f.label}</dt>
              <dd className="min-w-0 text-right sm:text-left">
                <span className="block text-base font-bold tabular-nums text-[#012619] dark:text-white">{f.value || '—'}</span>
                {f.sub && <span className="block truncate text-[13px] text-[#5b6f65] dark:text-gray-400">{f.sub}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {booked.length > 0 && (
        <div className="pb-5">
          <h3 className="px-4 sm:px-5 pb-3 text-base font-bold text-[#012619] dark:text-white">{g('bookedJobs')}</h3>
          <ul className={`${ROW_LIST} border-b`}>{booked.map(row)}</ul>
        </div>
      )}

      <div className="px-4 sm:px-5 pb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 className="text-base font-bold text-[#012619] dark:text-white">{g('pastJobs')}</h3>
        {types.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {(['all', ...types] as const).map(k => (
              <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)} className={pill(type === k)}>
                {g(`type_${k}`)}
              </button>
            ))}
          </div>
        )}
      </div>
      {shown.length === 0
        ? <div className="border-t border-[#e8eeeb] dark:border-gray-700"><EmptyState title={g('noPastJobs')} /></div>
        : <ul className={ROW_LIST}>{shown.map(row)}</ul>}
    </section>
  )
}
