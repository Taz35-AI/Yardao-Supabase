// src/components/features/service-bookings/garage/GarageHistoryView.tsx
// Every past job, newest first and grouped by day, with filters.
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { useLang } from '@/lib/i18n'
import { logger } from '@/lib/logger'
import type { ServiceBooking } from '@/types/serviceBookings'
import { serviceBookingHistoryService } from '@/lib/services/serviceBookingHistoryService'
import { regKey } from '@/utils/serviceBookings/regSearch'
import {
  JOB_TYPES, LUNCH_REG, isClosed, parseDateStr, toDateStr, type HistoryJob, type JobType,
} from '@/utils/serviceBookings/jobHistory'
import { JobRow } from './JobRow'
import {
  BTN_PRIMARY, BTN_QUIET, EmptyState, PANEL, ROW_LIST, SELECT, useGarageT, useJobCount,
} from './shared'

const PAGE_SIZE = 50
const PERIODS = ['30', '90', '365', 'all'] as const
type Period = (typeof PERIODS)[number]
const STATUSES = ['all', 'completed', 'notInvoiced', 'open', 'cancelled'] as const
export type HistoryStatus = (typeof STATUSES)[number]

interface GarageHistoryViewProps {
  organizationId: string | null
  /** Live bookings; a new list means something changed, so load again. */
  bookings: ServiceBooking[]
  bayNames?: string[]
  status: HistoryStatus
  onStatusChange: (status: HistoryStatus) => void
  onOpenBooking: (booking: ServiceBooking) => void
  onOpenDay: (date: string) => void
  onPickReg: (reg: string) => void
}

function matchesStatus(job: HistoryJob, status: HistoryStatus): boolean {
  if (status === 'notInvoiced') return job.invoice === 'notInvoiced'
  if (job.registration === LUNCH_REG) return false
  if (status === 'all') return job.status !== 'cancelled'
  if (status === 'open') return !isClosed(job.status)
  return job.status === status
}

export function GarageHistoryView({
  organizationId, bookings, bayNames, status, onStatusChange, onOpenBooking, onOpenDay, onPickReg,
}: GarageHistoryViewProps) {
  const g = useGarageT()
  const jobCount = useJobCount()
  const { locale } = useLang()
  const [period, setPeriod] = useState<Period>('90')
  const [type, setType] = useState<JobType | 'all'>('all')
  const [where, setWhere] = useState<'all' | 'workshop' | 'external'>('all')
  const [mechanic, setMechanic] = useState('all')
  const [text, setText] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [loaded, setLoaded] = useState<{ period: Period; jobs: HistoryJob[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!organizationId) return
    let current = true
    const from = period === 'all' ? null : toDateStr(new Date(Date.now() - Number(period) * 86400000))
    serviceBookingHistoryService
      .getJobs(organizationId, from, toDateStr(new Date()))
      .then(jobs => {
        if (!current) return
        setLoaded({ period, jobs })
        setFailed(false)
      })
      .catch(err => {
        logger.error('Garage history failed to load:', err)
        if (current) setFailed(true)
      })
    return () => { current = false }
  }, [organizationId, period, bookings, attempt])

  useEffect(() => { setLimit(PAGE_SIZE) }, [period, status, type, where, mechanic, text])

  const jobs = loaded?.period === period ? loaded.jobs : null
  const mechanics = useMemo(
    () => [...new Set((jobs ?? []).map(j => j.mechanic).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [jobs],
  )

  const filtered = useMemo(() => {
    const words = text.trim().toLowerCase()
    const reg = regKey(text)
    return (jobs ?? []).filter(j =>
      matchesStatus(j, status) &&
      (type === 'all' || j.types.includes(type)) &&
      (where === 'all' || (where === 'external') === j.isExternal) &&
      (mechanic === 'all' || j.mechanic === mechanic) &&
      (!words ||
        (reg.length > 0 && regKey(j.registration).includes(reg)) ||
        [j.make, j.model, ...j.works, j.garageName, j.mechanic, j.customer, j.notes]
          .some(v => v.toLowerCase().includes(words))))
  }, [jobs, status, type, where, mechanic, text])

  const days = useMemo(() => {
    const groups: Array<{ date: string; jobs: HistoryJob[] }> = []
    for (const job of filtered.slice(0, limit)) {
      const last = groups[groups.length - 1]
      if (last?.date === job.date) last.jobs.push(job)
      else groups.push({ date: job.date, jobs: [job] })
    }
    return groups
  }, [filtered, limit])

  const filtersOn = status !== 'all' || type !== 'all' || where !== 'all' || mechanic !== 'all' || !!text.trim()
  const clearFilters = () => {
    onStatusChange('all')
    setType('all')
    setWhere('all')
    setMechanic('all')
    setText('')
  }

  const list = () => {
    if (failed) {
      return (
        <EmptyState title={g('loadFailed')} hint={g('loadFailedHint')}>
          <button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1) }} className={BTN_PRIMARY}>
            {g('tryAgain')}
          </button>
        </EmptyState>
      )
    }
    if (!jobs) {
      return (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#5b6f65] dark:text-gray-400" role="status">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {g('loadingJobs')}
        </div>
      )
    }
    if (filtered.length === 0) {
      return (
        <EmptyState title={g('historyEmpty')} hint={filtersOn ? g('historyEmptyFiltered') : undefined}>
          {filtersOn && <button type="button" onClick={clearFilters} className={BTN_QUIET}>{g('clearFilters')}</button>}
        </EmptyState>
      )
    }
    return (
      <>
        {days.map(d => (
          <div key={d.date} className="border-b last:border-b-0 border-[#e8eeeb] dark:border-gray-700">
            <h3 className="px-4 sm:px-5 py-2 text-[13px] font-semibold text-[#4a5e54] dark:text-gray-300 bg-[#f3f7f5] dark:bg-gray-900/40 first-letter:uppercase">
              {parseDateStr(d.date).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </h3>
            <ul className={ROW_LIST}>
              {d.jobs.map(j => (
                <JobRow key={j.key} job={j} within="day" bayNames={bayNames}
                  onOpen={onOpenBooking} onOpenDay={onOpenDay} onPickReg={onPickReg} />
              ))}
            </ul>
          </div>
        ))}
        {filtered.length > limit && (
          <div className="p-4 flex justify-center border-t border-[#e8eeeb] dark:border-gray-700">
            <button type="button" onClick={() => setLimit(n => n + PAGE_SIZE)} className={BTN_QUIET}>
              {g('showMore', { count: filtered.length - limit })}
            </button>
          </div>
        )}
      </>
    )
  }

  return (
    <section className={`${PANEL} overflow-hidden`}>
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold text-[#012619] dark:text-white">{g('historyTitle')}</h2>
          {jobs && !failed && (
            <span className="text-sm tabular-nums text-[#5b6f65] dark:text-gray-400" role="status">{jobCount(filtered.length)}</span>
          )}
        </div>
        <div className="grid grid-cols-2 xl:grid-cols-[minmax(240px,1fr)_repeat(5,auto)] gap-2">
          <div className="relative col-span-2 xl:col-span-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6b7f75]" aria-hidden />
            <input value={text} onChange={e => setText(e.target.value)}
              placeholder={g('filterText')} aria-label={g('filterText')}
              className={`${SELECT} w-full pl-9 placeholder:text-[#6b7f75]`} />
          </div>
          <select aria-label={g('periodLabel')} value={period} onChange={e => setPeriod(e.target.value as Period)} className={SELECT}>
            {PERIODS.map(p => <option key={p} value={p}>{g(`period_${p}`)}</option>)}
          </select>
          <select aria-label={g('statusLabel')} value={status} onChange={e => onStatusChange(e.target.value as HistoryStatus)} className={SELECT}>
            {STATUSES.map(s => <option key={s} value={s}>{g(`status_${s}`)}</option>)}
          </select>
          <select aria-label={g('typeLabel')} value={type} onChange={e => setType(e.target.value as JobType | 'all')} className={SELECT}>
            <option value="all">{g('typeAny')}</option>
            {JOB_TYPES.map(k => <option key={k} value={k}>{g(`type_${k}`)}</option>)}
          </select>
          <select aria-label={g('whereLabel')} value={where} onChange={e => setWhere(e.target.value as typeof where)} className={SELECT}>
            <option value="all">{g('whereAll')}</option>
            <option value="workshop">{g('whereWorkshop')}</option>
            <option value="external">{g('whereExternal')}</option>
          </select>
          <select aria-label={g('mechanicLabel')} value={mechanic} onChange={e => setMechanic(e.target.value)} className={`${SELECT} col-span-2 xl:col-span-1`}>
            <option value="all">{g('mechanicAll')}</option>
            {mechanics.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
      </div>
      <div className="border-t border-[#e8eeeb] dark:border-gray-700">{list()}</div>
    </section>
  )
}
