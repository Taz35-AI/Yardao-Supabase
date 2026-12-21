// src/components/features/service-bookings/ServiceTodayView.tsx
// The Workshop tab: one day at a time, as the bay schedule (day or week) or as
// a list of booking cards. The parent supplies the schedule; this component
// owns the date header, the view switch and the list.
'use client'

import React from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import type { ServiceBooking } from '@/types/serviceBookings'
import { useT, useLang } from '@/lib/i18n'
import { getDateInputValue, parseDateFromInput } from '@/utils/serviceBookings/dateHelpers'
import { LUNCH_REG, isGarageEntry, toDateStr } from '@/utils/serviceBookings/jobHistory'
import { BookingSection, type BookingActions } from './garage/BookingCard'
import { EmptyState, FOCUS, PANEL, useGarageT, useJobCount } from './garage/shared'

export type WorkshopTabView = 'day' | 'week' | 'list'

interface ServiceTodayViewProps extends BookingActions {
  selectedDate: Date
  onDateChange: (date: Date) => void
  bookings: ServiceBooking[]
  view: WorkshopTabView
  onViewChange: (view: WorkshopTabView) => void
  /** Week is a tablet/desktop planning view; phones don't get it. */
  allowWeek: boolean
  bayNames?: string[]
  /** The bay schedule, shown for the day and week views. */
  schedule: React.ReactNode
}

export function ServiceTodayView({
  selectedDate, onDateChange, bookings, view, onViewChange, allowWeek, bayNames, schedule, ...actions
}: ServiceTodayViewProps) {
  const t = useT()
  const g = useGarageT()
  const jobCount = useJobCount()
  const { locale } = useLang()
  const isToday = selectedDate.toDateString() === new Date().toDateString()

  // Carried-over markers belong to the schedule's trail; the list only shows
  // jobs that can be acted on.
  const dateStr = toDateStr(selectedDate)
  const startOf = (b: ServiceBooking) => (b.isExternalProvider ? b.externalProvider?.customTime : b.timeSlot) || '00:00'
  const dayJobs = bookings
    .filter(b => b.date === dateStr && b.status !== 'cancelled' && !b.carriedForward)
    .sort((a, b) => startOf(a).localeCompare(startOf(b)))
  const atGarage = dayJobs.filter(isGarageEntry)
  const jobTotal = dayJobs.filter(b => b.registration !== LUNCH_REG).length

  const goTo = (days: number | 'today') => {
    const d = days === 'today' ? new Date() : new Date(selectedDate)
    if (days !== 'today') d.setDate(d.getDate() + days)
    d.setHours(0, 0, 0, 0)
    onDateChange(d)
  }

  const step = `h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#4a5e54] dark:text-gray-300 hover:bg-[#eef3f0] dark:hover:bg-gray-700 transition-colors ${FOCUS}`
  const views: Array<[WorkshopTabView, string]> = [
    ['day', t('serviceBookings.today.workshopDayToggle')],
    ...(allowWeek ? [['week', t('serviceBookings.today.workshopWeekToggle')] as [WorkshopTabView, string]] : []),
    ['list', g('viewList')],
  ]

  return (
    <section className={`${PANEL} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 sm:px-4 py-3">
        <div className="flex min-w-0 items-center gap-1">
          <button type="button" className={step} onClick={() => goTo(-1)} aria-label={t('serviceBookings.filters.previousDay')}>
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button type="button" className={step} onClick={() => goTo(1)} aria-label={t('serviceBookings.filters.nextDay')}>
            <ChevronRight className="w-5 h-5" />
          </button>
          {/* The date itself is the picker: a see-through date input covers it. */}
          <label className="relative ml-1 min-w-0 flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-[#eef3f0] dark:hover:bg-gray-700 focus-within:ring-2 focus-within:ring-[#025940]/50">
            <span className="truncate text-base sm:text-lg font-bold text-[#012619] dark:text-white first-letter:uppercase">
              {selectedDate.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
            </span>
            <ChevronDown className="w-4 h-4 flex-shrink-0 text-[#5b6f65] dark:text-gray-400" aria-hidden />
            <input
              type="date"
              aria-label={t('serviceBookings.filters.dateAria')}
              value={getDateInputValue(selectedDate)}
              onChange={e => { if (e.target.value) onDateChange(parseDateFromInput(e.target.value)) }}
              onClick={e => { try { e.currentTarget.showPicker() } catch { /* older browsers open it themselves */ } }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </label>
          {!isToday && (
            <button type="button" onClick={() => goTo('today')}
              className={`h-8 px-3 rounded-lg bg-[#b3f243] hover:bg-[#9fd93a] text-[13px] font-semibold text-[#012619] ${FOCUS}`}>
              {t('serviceBookings.filters.today')}
            </button>
          )}
          <span className="hidden sm:inline ml-2 text-sm tabular-nums text-[#5b6f65] dark:text-gray-400">
            {jobTotal === 0 ? t('serviceBookings.today.headerNoBookings') : jobCount(jobTotal)}
          </span>
        </div>

        <div className="flex items-center gap-0.5 rounded-xl bg-[#eef3f0] dark:bg-gray-900/50 p-1" role="group">
          {views.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => onViewChange(key)}
              className={`h-8 px-3.5 rounded-lg text-[13px] font-semibold transition-colors ${FOCUS} ${
                view === key
                  ? 'bg-white dark:bg-gray-700 text-[#012619] dark:text-white shadow-sm'
                  : 'text-[#5b6f65] dark:text-gray-400 hover:text-[#012619] dark:hover:text-white'
              }`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-[#e8eeeb] dark:border-gray-700">
        {view !== 'list' ? schedule : dayJobs.length === 0 ? (
          <EmptyState title={t('serviceBookings.today.emptyNoBookingsForDate')} />
        ) : (
          <div className="p-3 sm:p-4 space-y-6">
            <BookingSection title={t('serviceBookings.today.sectionInProgress')} bayNames={bayNames}
              bookings={dayJobs.filter(b => b.status === 'in-progress')} {...actions} />
            <BookingSection title={t('serviceBookings.today.sectionScheduled')} bayNames={bayNames}
              bookings={dayJobs.filter(b => b.status === 'scheduled')} {...actions} />
            <BookingSection title={g('atGarage')} bayNames={bayNames} collapsible bookings={atGarage} {...actions} />
            <BookingSection title={t('serviceBookings.today.sectionCompleted')} bayNames={bayNames}
              bookings={dayJobs.filter(b => b.status === 'completed')} {...actions} />
          </div>
        )}
      </div>
    </section>
  )
}
