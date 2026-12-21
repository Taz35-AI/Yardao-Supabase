// src/components/features/service-bookings/garage/SlotActionSheet.tsx
// Shown after free slots are picked on the workshop schedule: book a job there
// or block the time for a break. A sheet from the bottom on phones, a small
// dialog on bigger screens.
'use client'

import React, { useEffect, useRef } from 'react'
import { CalendarPlus, Coffee, Minus, Plus, X } from 'lucide-react'
import { useLang, useT } from '@/lib/i18n'
import { formatDuration } from '@/lib/utils/duration'
import { bayLabel } from '@/utils/serviceBookings/bayLabels'
import { getBookingEndTime } from '@/utils/serviceBookings/slotHelpers'
import { FOCUS, useGarageT } from './shared'

export interface SlotPick {
  bay: number
  timeSlot: string
  slotCount: number
}

interface SlotActionSheetProps {
  pick: SlotPick
  date: Date
  bayNames?: string[]
  /** Free slots in a row from the picked start; the length can't go past it. */
  maxSlots: number
  onLengthChange: (slotCount: number) => void
  /** Left out for users who can't create bookings. */
  onBook?: () => void
  /** New bookings can't be made on a day that has passed; breaks can. */
  isPastDay: boolean
  onBreak: () => void
  onClose: () => void
}

export function SlotActionSheet({
  pick, date, bayNames, maxSlots, onLengthChange, onBook, isPastDay, onBreak, onClose,
}: SlotActionSheetProps) {
  const t = useT()
  const g = useGarageT()
  const { locale } = useLang()
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => previous?.focus?.({ preventScroll: true })
  }, [])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return }
    if (e.key !== 'Tab') return
    const items = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)')
    if (!items?.length) return
    const first = items[0], last = items[items.length - 1]
    const at = document.activeElement
    if (e.shiftKey && (at === first || at === dialogRef.current)) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus() }
  }

  const stepBtn = `h-11 w-11 inline-flex items-center justify-center rounded-xl border border-[#c8d5ce] dark:border-gray-600 text-[#025940] dark:text-[#72A68E] hover:bg-[#f3f7f5] dark:hover:bg-gray-700 disabled:opacity-35 disabled:pointer-events-none transition-colors ${FOCUS}`
  const choice = `w-full min-h-[64px] px-4 py-3 flex items-center gap-3 rounded-xl text-left transition-colors ${FOCUS}`

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/40"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="slot-sheet-title"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        onClick={e => e.stopPropagation()}
        className="w-full sm:max-w-sm bg-white dark:bg-gray-800 rounded-t-2xl sm:rounded-2xl border border-[#dfe7e3] dark:border-gray-700 shadow-2xl p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="slot-sheet-title" className="text-xl font-bold tabular-nums text-[#012619] dark:text-white">
              {pick.timeSlot.split('-')[0]} – {getBookingEndTime(pick.timeSlot, pick.slotCount)}
            </h2>
            <p className="mt-0.5 text-sm text-[#5b6f65] dark:text-gray-400">
              {bayLabel(bayNames, pick.bay, t('serviceBookings.grid.bayHeader', { count: pick.bay }))}
              {' · '}
              {date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('serviceBookings.common.cancel')}
            className={`-mr-1 -mt-1 h-10 w-10 flex-shrink-0 inline-flex items-center justify-center rounded-lg text-[#5b6f65] dark:text-gray-400 hover:bg-[#eef3f0] dark:hover:bg-gray-700 ${FOCUS}`}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-[#012619] dark:text-white">{g('slotLength')}</span>
          <div className="flex items-center gap-2">
            <button type="button" className={stepBtn} aria-label={g('slotShorter')}
              disabled={pick.slotCount <= 1} onClick={() => onLengthChange(pick.slotCount - 1)}>
              <Minus className="w-4 h-4" />
            </button>
            <span aria-live="polite" className="w-20 text-center text-base font-bold tabular-nums text-[#012619] dark:text-white">
              {formatDuration(pick.slotCount * 30)}
            </span>
            <button type="button" className={stepBtn} aria-label={g('slotLonger')}
              disabled={pick.slotCount >= maxSlots} onClick={() => onLengthChange(pick.slotCount + 1)}>
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {onBook && (
            <button type="button" onClick={onBook} disabled={isPastDay}
              className={`${choice} bg-[#b3f243] hover:bg-[#9fd93a] text-[#012619] disabled:opacity-40 disabled:pointer-events-none`}>
              <CalendarPlus className="w-5 h-5 flex-shrink-0" aria-hidden />
              <span>
                <span className="block text-base font-bold">{g('slotBooking')}</span>
                <span className="block text-[13px]">{isPastDay ? g('slotPastDay') : g('slotBookingHint')}</span>
              </span>
            </button>
          )}
          <button type="button" onClick={onBreak}
            className={`${choice} border border-[#c8d5ce] dark:border-gray-600 text-[#012619] dark:text-white hover:bg-[#f3f7f5] dark:hover:bg-gray-700`}>
            <Coffee className="w-5 h-5 flex-shrink-0 text-[#025940] dark:text-[#72A68E]" aria-hidden />
            <span>
              <span className="block text-base font-bold">{g('slotBreak')}</span>
              <span className="block text-[13px] text-[#5b6f65] dark:text-gray-400">{g('slotBreakHint')}</span>
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
