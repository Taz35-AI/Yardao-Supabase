// src/components/features/service-bookings/garage/JobRow.tsx
// One line of garage history. Clicking the row opens the job's details; the
// calendar button jumps to the day it was booked for.
'use client'

import React from 'react'
import { CalendarDays, Gauge, MapPin, User, Wrench } from 'lucide-react'
import { useLang, useT, localizeWorkList } from '@/lib/i18n'
import { bayLabel } from '@/utils/serviceBookings/bayLabels'
import { parseDateStr, type HistoryJob } from '@/utils/serviceBookings/jobHistory'
import type { ServiceBooking } from '@/types/serviceBookings'
import { Chip, FOCUS, JobStateChip, Plate, useGarageT } from './shared'

interface JobRowProps {
  job: HistoryJob
  bayNames?: string[]
  /** 'vehicle': rows of one vehicle, so lead with the date.
   *  'day': rows under a day heading, so lead with the time and show the reg. */
  within: 'vehicle' | 'day'
  onOpen: (booking: ServiceBooking) => void
  onOpenDay: (date: string) => void
  onPickReg?: (reg: string) => void
}

export function JobRow({ job, bayNames, within, onOpen, onOpenDay, onPickReg }: JobRowProps) {
  const t = useT()
  const g = useGarageT()
  const { locale } = useLang()
  const { booking } = job
  const date = parseDateStr(job.date)
  const title = localizeWorkList(t, job.works).join(' + ') || t('serviceBookings.workFallback.service')
  const vehicle = [job.make, job.model].filter(Boolean).join(' ')
  const time = job.isExternal
    ? booking?.externalProvider?.customTime
    : booking?.timeSlot?.split('-')[0]?.trim()
  const where = job.isExternal
    ? job.garageName || g('whereExternal')
    : job.serviceBay && booking
      ? bayLabel(bayNames, job.serviceBay, t('serviceBookings.content.upcomingLocationBay', { bay: job.serviceBay }))
      : g('whereWorkshop')
  const titleCls = 'text-[15px] font-semibold leading-snug text-[#012619] dark:text-white'

  return (
    <li className="relative flex gap-3 sm:gap-5 px-4 sm:px-5 py-3.5 hover:bg-[#f6f9f7] dark:hover:bg-gray-700/40 transition-colors">
      <div className="w-[60px] sm:w-[88px] flex-shrink-0 pt-0.5 tabular-nums">
        {within === 'vehicle' ? (
          <>
            <div className="text-sm font-bold text-[#012619] dark:text-white">
              {date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
            </div>
            <div className="text-[13px] text-[#5b6f65] dark:text-gray-400">{date.getFullYear()}</div>
          </>
        ) : (
          <div className="text-sm font-bold text-[#012619] dark:text-white break-words">{time || '—'}</div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        {within === 'day' && (
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onPickReg?.(job.registration)}
              title={g('seeHistory', { reg: job.registration })}
              className={`relative z-10 rounded hover:brightness-95 ${FOCUS}`}
            >
              <Plate reg={job.registration} size="sm" />
            </button>
            {vehicle && <span className="text-sm text-[#5b6f65] dark:text-gray-400">{vehicle}</span>}
          </div>
        )}
        {booking ? (
          <button
            type="button"
            onClick={() => onOpen(booking)}
            // The stretched ::after makes the whole row clickable.
            className={`text-left rounded after:absolute after:inset-0 ${titleCls} ${FOCUS}`}
          >
            {title}
          </button>
        ) : (
          <p className={titleCls}>{title}</p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[#5b6f65] dark:text-gray-400">
          <span className="inline-flex items-center gap-1.5">
            {job.isExternal ? <MapPin className="w-3.5 h-3.5" aria-hidden /> : <Wrench className="w-3.5 h-3.5" aria-hidden />}
            {where}
          </span>
          {job.mechanic && (
            <span className="inline-flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" aria-hidden />{job.mechanic}
            </span>
          )}
          {job.mileage !== undefined && (
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Gauge className="w-3.5 h-3.5" aria-hidden />{g('miles', { count: job.mileage.toLocaleString(locale) })}
            </span>
          )}
          {job.customer && <span>{job.customer}</span>}
        </div>
        {job.notes && <p className="mt-1.5 text-[13px] text-[#4a5e54] dark:text-gray-300 line-clamp-2">{job.notes}</p>}
      </div>

      <div className="flex flex-col items-end gap-2 flex-shrink-0">
        {booking ? <JobStateChip job={job} /> : <Chip tone="grey">{g('manualRecord')}</Chip>}
        {booking && (
          <button
            type="button"
            onClick={() => onOpenDay(job.date)}
            title={g('openDay')}
            aria-label={g('openDay')}
            className={`relative z-10 p-1.5 rounded-lg text-[#5b6f65] dark:text-gray-400 hover:bg-[#e4ece8] hover:text-[#025940] dark:hover:bg-gray-600 dark:hover:text-white transition-colors ${FOCUS}`}
          >
            <CalendarDays className="w-4 h-4" />
          </button>
        )}
      </div>
    </li>
  )
}
