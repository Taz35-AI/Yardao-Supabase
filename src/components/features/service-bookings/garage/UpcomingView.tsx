// src/components/features/service-bookings/garage/UpcomingView.tsx
// Work still to be done, in date order: jobs left open from earlier days,
// vehicles away at an external garage, then today, tomorrow and onwards.
'use client'

import React, { useMemo } from 'react'
import { useLang } from '@/lib/i18n'
import type { ServiceBooking } from '@/types/serviceBookings'
import { isGarageEntry, isOpenJob, isOverdueJob, parseDateStr, toDateStr } from '@/utils/serviceBookings/jobHistory'
import { BookingSection, type BookingActions } from './BookingCard'
import { EmptyState, PANEL, pill, useGarageT } from './shared'

export type UpcomingFilter = 'all' | 'overdue' | 'garage'

// More than this many overdue jobs would push today off the screen, so the
// group starts closed.
const OVERDUE_OPEN_LIMIT = 3

interface UpcomingViewProps extends BookingActions {
  bookings: ServiceBooking[]
  bayNames?: string[]
  filter: UpcomingFilter
  onFilterChange: (filter: UpcomingFilter) => void
}

const byTime = (a: ServiceBooking, b: ServiceBooking) => {
  const time = (x: ServiceBooking) => (x.isExternalProvider ? x.externalProvider?.customTime : x.timeSlot) || ''
  return a.date.localeCompare(b.date) || time(a).localeCompare(time(b))
}

export function UpcomingView({ bookings, bayNames, filter, onFilterChange, ...actions }: UpcomingViewProps) {
  const g = useGarageT()
  const { locale } = useLang()
  const todayStr = toDateStr(new Date())

  const { overdue, garage, days, aheadCount } = useMemo(() => {
    const open = bookings.filter(isOpenJob).sort(byTime)
    const ahead = open.filter(b => !isGarageEntry(b) && b.date >= todayStr)
    const byDay = new Map<string, ServiceBooking[]>()
    for (const b of ahead) byDay.set(b.date, [...(byDay.get(b.date) ?? []), b])
    return {
      overdue: open.filter(b => isOverdueJob(b, todayStr)).reverse(),
      garage: open.filter(isGarageEntry),
      days: [...byDay],
      aheadCount: ahead.length,
    }
  }, [bookings, todayStr])

  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const dayTitle = (date: string) => {
    const label = parseDateStr(date).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })
    if (date === todayStr) return `${g('today')}, ${label}`
    if (date === toDateStr(tomorrow)) return `${g('tomorrow')}, ${label}`
    return label
  }

  const filters: Array<[UpcomingFilter, string, number]> = [
    ['all', g('filterAll'), overdue.length + garage.length + aheadCount],
    ['overdue', g('stillOpen'), overdue.length],
    ['garage', g('whereExternal'), garage.length],
  ]
  const shown = { all: overdue.length + garage.length + aheadCount, overdue: overdue.length, garage: garage.length }[filter]
  const shared = { bayNames, ...actions }

  return (
    <section className={`${PANEL} p-4 sm:p-5`}>
      <div className="flex flex-wrap gap-1.5 mb-5">
        {filters.map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => onFilterChange(key)} className={pill(filter === key)}>
            {label} <span className="tabular-nums opacity-80">{count}</span>
          </button>
        ))}
      </div>

      {shown === 0 ? (
        <EmptyState title={g(filter === 'overdue' ? 'emptyOverdue' : filter === 'garage' ? 'emptyGarage' : 'emptyUpcoming')} />
      ) : (
        <div className="space-y-6">
          {filter !== 'garage' && (
            <BookingSection
              // Remount so the group opens when it's filtered to.
              key={`overdue-${filter}`}
              title={g('stillOpen')}
              hint={g('stillOpenHint')}
              bookings={overdue}
              collapsible={filter === 'all' && overdue.length > OVERDUE_OPEN_LIMIT}
              showDate
              {...shared}
            />
          )}
          {filter !== 'overdue' && (
            <BookingSection
              key={`garage-${filter}`}
              title={g('atGarage')}
              bookings={garage}
              collapsible={filter === 'all'}
              showDate
              {...shared}
            />
          )}
          {filter === 'all' && days.map(([date, list]) => (
            <BookingSection key={date} title={dayTitle(date)} bookings={list} {...shared} />
          ))}
        </div>
      )}
    </section>
  )
}
