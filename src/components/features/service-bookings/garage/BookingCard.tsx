// src/components/features/service-bookings/garage/BookingCard.tsx
// One booking in the day list and the Upcoming view, with its quick actions:
// check in / return / complete, parts, mechanic, and Edit / Delete in the menu.
'use client'

import React, { useEffect, useRef, useState } from 'react'
import { ChevronDown, Edit2, MapPin, MoreVertical, Package, RotateCcw, Trash2, Wrench } from 'lucide-react'
import type { ServiceBooking } from '@/types/serviceBookings'
import { useT, useLang, localizeWorkRequired } from '@/lib/i18n'
import { useMechanics } from '@/hooks/useMechanics'
import { useServiceBookings } from '@/hooks/useServiceBookings'
import { getBookingEndTime } from '@/utils/serviceBookings/slotHelpers'
import { bayLabel } from '@/utils/serviceBookings/bayLabels'
import { isMotJob, isGarageEntry, jobFromBooking, parseDateStr } from '@/utils/serviceBookings/jobHistory'
import { BookingDetailsModal } from '../BookingDetailsModal'
import { JobPartsModal } from '../JobPartsModal'
import { Chip, FOCUS, JobStateChip, Plate, useGarageT } from './shared'

export interface BookingActions {
  onMarkCompleted: (booking: ServiceBooking) => void
  onReturnFromGarage: (booking: ServiceBooking) => void
  onCheckInToGarage: (booking: ServiceBooking) => void
  onBookingEdit: (booking: ServiceBooking) => void
  onBookingDelete: (bookingId: string) => void
}

const isSynthetic = (b: ServiceBooking) => b.id.startsWith('garage-')

// Narrow cards (phones): mechanic + menu on one row, the buttons sharing the next.
const ACTION =
  `order-2 flex-1 @md:order-none @md:flex-none h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors ${FOCUS}`

function barColour(b: ServiceBooking): string {
  if (b.isExternalProvider || b.status === 'checked_in_to_garage') return 'bg-[#a58ac9]'
  if (b.status === 'in-progress') return 'bg-amber-400'
  if (b.status === 'completed') return 'bg-emerald-500'
  return 'bg-[#6f9bd1]'
}

function MoreMenu({ onEdit, onDelete }: { onEdit?: () => void; onDelete: () => void }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const item = 'flex w-full items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-left transition-colors'
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(o => !o)}
        aria-label={t('serviceBookings.content.moreMenu')} aria-haspopup="menu" aria-expanded={open}
        className={`h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#5b6f65] dark:text-gray-400 hover:bg-[#eef3f0] hover:text-[#012619] dark:hover:bg-gray-700 dark:hover:text-white transition-colors ${FOCUS}`}>
        <MoreVertical className="w-4 h-4" />
      </button>
      {open && (
        <div role="menu"
          className="absolute right-0 top-full mt-1 z-30 w-40 py-1 overflow-hidden rounded-xl bg-white dark:bg-gray-800 border border-[#dfe7e3] dark:border-gray-600 shadow-lg">
          {onEdit && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onEdit() }}
              className={`${item} text-[#012619] dark:text-gray-100 hover:bg-[#f3f7f5] dark:hover:bg-gray-700`}>
              <Edit2 className="w-4 h-4" aria-hidden /> {t('serviceBookings.action.edit')}
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onDelete() }}
            className={`${item} text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20`}>
            <Trash2 className="w-4 h-4" aria-hidden /> {t('serviceBookings.action.delete')}
          </button>
        </div>
      )}
    </div>
  )
}

export function BookingCard({
  booking, bayNames, showDate = false,
  onMarkCompleted, onReturnFromGarage, onCheckInToGarage, onBookingEdit, onBookingDelete,
}: BookingActions & { booking: ServiceBooking; bayNames?: string[]; showDate?: boolean }) {
  const t = useT()
  const { locale } = useLang()
  const { mechanics } = useMechanics()
  const { updateBooking } = useServiceBookings()
  const [detailsOpen, setDetailsOpen] = useState(false)
  // 🧩 Live job-parts capture. Internal jobs only: external garages supply
  // their own parts.
  const [partsOpen, setPartsOpen] = useState(false)

  const isExternal = !!booking.isExternalProvider
  const synthetic = isSynthetic(booking)
  const showParts = !isExternal && !synthetic
  const showMechanic = !synthetic && mechanics.length > 0

  const handleMechanicChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value
    const picked = mechanics.find(m => m.uid === id)
    await updateBooking(booking.id, {
      assignedMechanicId: id || null,
      assignedMechanicName: id ? picked?.displayName || picked?.email || 'Unknown' : null,
    })
  }

  // 🕐 Multi-slot aware: the end time covers the booking's full span.
  const span = Math.max(1, booking.slotCount ?? 1)
  const [slotStart, slotEnd] = (booking.timeSlot || '').split('-').map(s => s.trim())
  const startTime = isExternal
    ? booking.externalProvider?.customTime || t('serviceBookings.today.externalAllDay')
    : slotStart
  const endTime = isExternal ? '' : getBookingEndTime(booking.timeSlot, span) || slotEnd || ''

  const work = localizeWorkRequired(t, booking.workRequired, t('serviceBookings.workFallback.service'))
  const vehicleName = [booking.make, booking.model].filter(Boolean).join(' ')
  const notes = booking.notes?.trim()

  const addedBy = booking.createdByName?.includes('@') ? booking.createdByName.split('@')[0] : booking.createdByName
  const addedAt = booking.createdAt ? new Date(booking.createdAt) : null
  const addedDate = addedAt && !isNaN(addedAt.getTime())
    ? addedAt.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    : ''

  const atGarage = isGarageEntry(booking)
  const showCheckIn = isExternal && !atGarage && booking.status === 'scheduled'
  const showReturn = isExternal && atGarage
  const showComplete = !isExternal && (booking.status === 'scheduled' || booking.status === 'in-progress')

  return (
    <article className="@container relative flex rounded-xl border border-[#dfe7e3] dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-[#b9cbc2] dark:hover:border-gray-500 transition-colors">
      <div className={`w-1 flex-shrink-0 rounded-l-xl ${barColour(booking)}`} />

      <div className="flex min-w-0 flex-1 flex-col @3xl:flex-row @3xl:items-center gap-3 p-3 sm:px-4">
        <div className="flex min-w-0 flex-1 gap-3 sm:gap-4">
          <div className="w-[58px] flex-shrink-0 tabular-nums break-words">
            {showDate && (
              <div className="text-[13px] font-semibold text-[#025940] dark:text-[#72A68E]">
                {parseDateStr(booking.date).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
              </div>
            )}
            <div className="text-[15px] font-bold leading-tight text-[#012619] dark:text-white">{startTime}</div>
            {endTime && <div className="text-[13px] text-[#5b6f65] dark:text-gray-400">{endTime}</div>}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <Plate reg={booking.registration} />
              {vehicleName && <span className="text-sm text-[#5b6f65] dark:text-gray-400">{vehicleName}</span>}
              <JobStateChip job={jobFromBooking(booking)} />
              {isMotJob(booking.workRequired) && booking.status !== 'completed' && (
                <Chip tone="red">{t('serviceBookings.today.motDue')}</Chip>
              )}
            </div>
            {synthetic ? (
              <p className="mt-1.5 text-[15px] font-semibold leading-snug text-[#012619] dark:text-white">{work}</p>
            ) : (
              <button type="button" onClick={() => setDetailsOpen(true)}
                // The stretched ::after makes the whole card open the details.
                className={`mt-1.5 block text-left rounded text-[15px] font-semibold leading-snug text-[#012619] dark:text-white after:absolute after:inset-0 after:rounded-xl ${FOCUS}`}>
                {work}
              </button>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#5b6f65] dark:text-gray-400">
              {isExternal && booking.externalProvider?.garageName && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#4b2a7b] dark:text-[#d3c1ee]">
                  <MapPin className="w-3.5 h-3.5" aria-hidden />{booking.externalProvider.garageName}
                </span>
              )}
              {!isExternal && booking.serviceBay && (
                <span className="inline-flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5" aria-hidden />
                  {bayLabel(bayNames, booking.serviceBay, t('serviceBookings.content.upcomingLocationBay', { bay: booking.serviceBay }))}
                </span>
              )}
              {addedBy && (
                <span>
                  {t('serviceBookings.today.addedBy', {
                    name: addedBy,
                    onDate: addedDate ? t('serviceBookings.today.addedOnDate', { date: addedDate }) : '',
                  })}
                </span>
              )}
            </div>
            {notes && <p className="mt-1.5 text-sm text-[#4a5e54] dark:text-gray-300 line-clamp-2">{notes}</p>}
          </div>
        </div>

        {/* z-10 lifts the controls above the card-wide details button; an open
            menu goes higher still, over the next card's controls. */}
        <div className="relative z-10 has-[[aria-expanded=true]]:z-30 flex flex-wrap items-center gap-2 @md:pl-[74px] @3xl:pl-0 @3xl:flex-nowrap @3xl:justify-end">
          {/* 👤 Only when the org has mechanics; synthetic entries aren't real
              bookings, so they can't be assigned. */}
          {showMechanic && (
            <select
              value={booking.assignedMechanicId || ''}
              onChange={handleMechanicChange}
              aria-label={booking.assignedMechanicName
                ? t('serviceBookings.today.mechanicAssignedTitle', { name: booking.assignedMechanicName })
                : t('serviceBookings.today.assignMechanicTitle')}
              className={`h-9 flex-1 min-w-[60%] @md:flex-none @md:min-w-0 @md:max-w-[150px] px-2 rounded-lg border border-[#dfe7e3] dark:border-gray-600 bg-white dark:bg-gray-800 text-[13px] text-[#012619] dark:text-white ${FOCUS}`}
            >
              <option value="">{t('serviceBookings.today.mechanicPlaceholder')}</option>
              {booking.assignedMechanicId && !mechanics.some(m => m.uid === booking.assignedMechanicId) && (
                <option value={booking.assignedMechanicId}>
                  {booking.assignedMechanicName || t('serviceBookings.today.formerMechanic')}
                </option>
              )}
              {mechanics.map(m => <option key={m.uid} value={m.uid}>{m.displayName || m.email}</option>)}
            </select>
          )}
          {showParts && (
            <button type="button" onClick={() => setPartsOpen(true)} title={t('stock.jobParts.title')}
              className={`${ACTION} border border-[#c8d5ce] dark:border-gray-600 text-[#025940] dark:text-[#72A68E] hover:bg-[#f3f7f5] dark:hover:bg-gray-700`}>
              <Package className="w-4 h-4" aria-hidden /> {t('stock.jobParts.buttonLabel')}
            </button>
          )}
          {showCheckIn && (
            <button type="button" onClick={() => onCheckInToGarage(booking)}
              className={`${ACTION} bg-[#64459a] hover:bg-[#4d3379] text-white`}>
              <MapPin className="w-4 h-4" aria-hidden /> {t('serviceBookings.action.checkIn')}
            </button>
          )}
          {showReturn && (
            <button type="button" onClick={() => onReturnFromGarage(booking)}
              className={`${ACTION} bg-[#025940] hover:bg-[#012619] text-white`}>
              <RotateCcw className="w-4 h-4" aria-hidden /> {t('serviceBookings.action.return')}
            </button>
          )}
          {showComplete && (
            <button type="button" onClick={() => onMarkCompleted(booking)}
              className={`${ACTION} bg-[#025940] hover:bg-[#012619] text-white`}>
              {t('serviceBookings.action.complete')}
            </button>
          )}
          <div className={`ml-auto @3xl:ml-0 @md:order-none ${showMechanic ? 'order-1' : 'order-3'}`}>
            <MoreMenu
              onEdit={synthetic ? undefined : () => onBookingEdit(booking)}
              onDelete={() => onBookingDelete(booking.id)}
            />
          </div>
        </div>
      </div>

      <BookingDetailsModal
        booking={booking}
        isOpen={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        onEdit={onBookingEdit}
        bayNames={bayNames}
      />
      {showParts && <JobPartsModal booking={booking} isOpen={partsOpen} onClose={() => setPartsOpen(false)} />}
    </article>
  )
}

/** A titled group of cards. `collapsible` groups start closed. */
export function BookingSection({
  title, hint, bookings, collapsible = false, showDate, bayNames, ...actions
}: BookingActions & {
  title: string
  hint?: string
  bookings: ServiceBooking[]
  collapsible?: boolean
  showDate?: boolean
  bayNames?: string[]
}) {
  const g = useGarageT()
  const [open, setOpen] = useState(!collapsible)
  if (bookings.length === 0) return null

  const heading = (
    <>
      <span className="text-[15px] font-bold text-[#012619] dark:text-white first-letter:uppercase">{title}</span>
      <span className="text-sm tabular-nums text-[#5b6f65] dark:text-gray-400">{bookings.length}</span>
    </>
  )
  return (
    <section>
      {collapsible ? (
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
          className={`w-full flex items-center gap-2 px-4 py-3 rounded-xl bg-[#f3f7f5] dark:bg-gray-900/40 hover:bg-[#e8f0ec] dark:hover:bg-gray-700 text-left transition-colors ${FOCUS}`}>
          {heading}
          <span className="ml-auto text-[13px] font-medium text-[#025940] dark:text-[#72A68E]">{open ? g('hide') : g('show')}</span>
          <ChevronDown className={`w-4 h-4 text-[#025940] dark:text-[#72A68E] transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      ) : (
        <h3 className="flex items-baseline gap-2">{heading}</h3>
      )}
      {open && (
        <>
          {hint && <p className="mt-1 text-sm text-[#5b6f65] dark:text-gray-400">{hint}</p>}
          <div className="mt-2.5 space-y-2">
            {bookings.map(b => (
              <BookingCard key={b.id} booking={b} showDate={showDate} bayNames={bayNames} {...actions} />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
