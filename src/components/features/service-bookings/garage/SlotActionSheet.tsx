// src/components/features/service-bookings/garage/SlotActionSheet.tsx
// Shown after free slots are picked on the workshop schedule: book a job there
// or block the time for a break. Opens beside the picked slots; on phones it is
// a sheet from the bottom.
'use client'

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, X } from 'lucide-react'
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
  /** Free slots in a row from the picked start; the end time can't go past it. */
  maxSlots: number
  onLengthChange: (slotCount: number) => void
  /** Left out for users who can't create bookings. */
  onBook?: () => void
  /** New bookings can't be made on a day that has passed; breaks can. */
  isPastDay: boolean
  onBreak: () => void
  onClose: () => void
}

const GAP = 10
const EDGE = 12

export function SlotActionSheet({
  pick, date, bayNames, maxSlots, onLengthChange, onBook, isPastDay, onBreak, onClose,
}: SlotActionSheetProps) {
  const t = useT()
  const g = useGarageT()
  const { locale } = useLang()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<React.CSSProperties>()

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.focus({ preventScroll: true })
    return () => previous?.focus?.({ preventScroll: true })
  }, [])

  // Sit beside the highlighted slots: right if there's room, otherwise left.
  // With no room on either side, or on a phone, the CSS position is used.
  useLayoutEffect(() => {
    const place = () => {
      const dialog = dialogRef.current
      const slots = document.querySelector('[data-picked-slots]')?.getBoundingClientRect()
      if (!dialog || !slots || window.innerWidth < 640) { setPosition(undefined); return }
      const { offsetWidth: width, offsetHeight: height } = dialog
      const fitsRight = slots.right + GAP + width <= window.innerWidth - EDGE
      const left = fitsRight ? slots.right + GAP : slots.left - GAP - width
      if (left < EDGE) { setPosition(undefined); return }
      const top = Math.max(EDGE, Math.min(slots.top, window.innerHeight - height - EDGE))
      setPosition({ position: 'fixed', left, top })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return }
    if (e.key !== 'Tab') return
    const items = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select')
    if (!items?.length) return
    const first = items[0], last = items[items.length - 1]
    const at = document.activeElement
    if (e.shiftKey && (at === first || at === dialogRef.current)) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus() }
  }

  const label = 'block mb-1.5 text-[13px] font-medium text-[#5b6f65] dark:text-gray-400'
  const field = 'h-11 sm:h-10 w-full rounded-lg border px-3 text-base sm:text-[15px] font-semibold tabular-nums text-[#012619] dark:text-white'
  const button = `h-11 sm:h-10 flex-1 px-4 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${FOCUS}`

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 sm:bg-black/20"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="slot-sheet-title"
        tabIndex={-1}
        style={position}
        onKeyDown={handleKeyDown}
        onClick={e => e.stopPropagation()}
        className="w-full sm:w-[340px] overflow-hidden bg-white dark:bg-gray-800 rounded-t-2xl sm:rounded-xl border border-[#dfe7e3] dark:border-gray-600 shadow-[0_16px_40px_-8px_rgba(1,38,25,0.35)] outline-none"
      >
        <div className="flex items-start justify-between gap-3 pl-5 pr-3 pt-4 pb-3.5">
          <div className="min-w-0">
            <h2 id="slot-sheet-title" className="truncate text-base font-semibold text-[#012619] dark:text-white">
              {bayLabel(bayNames, pick.bay, t('serviceBookings.grid.bayHeader', { count: pick.bay }))}
            </h2>
            <p className="text-sm text-[#5b6f65] dark:text-gray-400 first-letter:uppercase">
              {date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('serviceBookings.common.cancel')}
            className={`h-9 w-9 flex-shrink-0 inline-flex items-center justify-center rounded-lg text-[#5b6f65] dark:text-gray-400 hover:bg-[#eef3f0] dark:hover:bg-gray-700 ${FOCUS}`}>
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="px-5 pb-5 grid grid-cols-[2fr_3fr] gap-3">
          <div>
            <span className={label}>{g('slotStart')}</span>
            <div className={`${field} flex items-center border-transparent bg-[#f3f7f5] dark:bg-gray-900/50`}>
              {pick.timeSlot.split('-')[0]}
            </div>
          </div>
          <div>
            <label htmlFor="slot-sheet-end" className={label}>{g('slotEnd')}</label>
            <div className="relative">
              <select
                id="slot-sheet-end"
                value={pick.slotCount}
                onChange={e => onLengthChange(Number(e.target.value))}
                className={`${field} appearance-none pr-9 cursor-pointer border-[#c8d5ce] dark:border-gray-600 bg-white dark:bg-gray-800 ${FOCUS}`}
              >
                {Array.from({ length: maxSlots }, (_, i) => i + 1).map(n => (
                  <option key={n} value={n}>
                    {getBookingEndTime(pick.timeSlot, n)} ({formatDuration(n * 30)})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5b6f65] dark:text-gray-400" aria-hidden />
            </div>
          </div>
        </div>

        <div className="px-5 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-[#e8eeeb] dark:border-gray-700 bg-[#f8faf9] dark:bg-gray-900/30">
          {onBook && isPastDay && (
            <p className="mb-3 text-[13px] text-[#5b6f65] dark:text-gray-400">{g('slotPastDay')}</p>
          )}
          <div className="flex gap-2.5">
            <button type="button" onClick={onBreak}
              className={`${button} border border-[#c8d5ce] dark:border-gray-600 bg-white dark:bg-gray-800 text-[#012619] dark:text-gray-100 hover:bg-[#f3f7f5] dark:hover:bg-gray-700`}>
              {g('slotBreak')}
            </button>
            {onBook && (
              <button type="button" onClick={onBook} disabled={isPastDay}
                className={`${button} bg-[#025940] hover:bg-[#03704f] text-white disabled:opacity-40 disabled:pointer-events-none`}>
                {g('slotBooking')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
