// src/components/features/service-bookings/ServiceBookingsContent.tsx
// The Garage tab: reg search, today's numbers, and four views (Workshop,
// Upcoming, Calendar, History). Owns every booking action and dialog; the
// views under ./garage and ./booking-workspace only display and report clicks.
'use client'

import React, { useState, useEffect, useRef, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { useFleetData } from '@/hooks/useFleetData'
import { useYardData } from '@/contexts/YardDataContext'
import { useVehicleTransfers } from '@/hooks/useVehicleTransfers'
import { ServiceCalendar, ServiceCalendarRef } from './ServiceCalendar'
import ServiceBookingModal from './ServiceBookingModal'
import { ServiceTodayView, type WorkshopTabView } from './ServiceTodayView'
import { GarageHistoryView, type HistoryStatus } from './garage/GarageHistoryView'
import { UpcomingView, type UpcomingFilter } from './garage/UpcomingView'
import { VehicleSearchPanel, type PrefillVehicle } from './garage/VehicleSearchPanel'
import { SlotActionSheet, type SlotPick } from './garage/SlotActionSheet'
import { BTN_QUIET, FOCUS, PANEL, Plate, useGarageT } from './garage/shared'
import { BookingWorkspace } from './booking-workspace/BookingWorkspace'
import { WorkshopScheduleGrid } from './booking-workspace/WorkshopScheduleGrid'
import { WorkshopWeekGrid } from './booking-workspace/WorkshopWeekGrid'
import { WorkshopGridFilters } from './booking-workspace/WorkshopGridFilters'
import { ExternalBookingsTicker } from './booking-workspace/ExternalBookingsTicker'
import { BookingDetailsModal } from './BookingDetailsModal'
import { JobPartsModal } from './JobPartsModal'
import { useServiceBookings, setServiceBookingsModalHandler } from '@/hooks/useServiceBookings'
import { usePermissions } from '@/hooks/usePermissions'
import { isAdminRole } from '@/lib/permissions'
import { useMechanics } from '@/hooks/useMechanics'
import { useBranches } from '@/hooks/useBranches'
import { useCustomers } from '@/hooks/useCustomers'
import { DEFAULT_SERVICE_BAY_COUNT } from '@/types/branch'
import { bookingCoversSlot, getBookingEndTime } from '@/utils/serviceBookings/slotHelpers'
import { bayLabel } from '@/utils/serviceBookings/bayLabels'
import type { PartsStatus } from '@/lib/utils/partsStatus'
import { WorkingReportModal } from './WorkingReportModal'
import { ToolbarKebab } from './ToolbarKebab'
import { userProfileService } from '@/lib/firestore'
import { Card, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import {
  Wrench, RefreshCw, BarChart3, CalendarDays, ChevronRight, History, ListChecks,
  Plus, Search, ChevronLeft, X, Package, Download
} from 'lucide-react'
import { exportNotInvoicedJobs, isNotInvoiced } from '@/utils/serviceBookings/exportNotInvoiced'
import { MIN_REG_SEARCH, regKey, regMatches } from '@/utils/serviceBookings/regSearch'
import { LUNCH_REG, isGarageEntry, isOpenJob, isOverdueJob, parseDateStr, toDateStr } from '@/utils/serviceBookings/jobHistory'
import { logger } from '@/lib/logger'
import { useT, useLang, localizeWorkRequired } from '@/lib/i18n'
import { toast } from 'sonner'

// Professional Modal Components
import { ConfirmationModal } from '@/components/common/Modals/ConfirmationModal'
import { AlertModal } from '@/components/common/Modals/AlertModal'

// shared types
import type { ServiceBooking, TimeSlot } from '@/types/serviceBookings'

// ─── Time Slots ───────────────────────────────────────────────────────────────
// 30-min atomic granularity (25 slots, 08:00 → 20:30). Multi-slot bookings
// span N consecutive slots — a 90-min job = 3 slots, MOT 60-min = 2, etc.
// Legacy bookings (created when slots were 90 min, e.g. timeSlot
// "08:30-10:00") still render correctly because slotHelpers.getSlotIndex
// + getEffectiveSlotCount fall back to start-time matching and infer span
// from the id's duration.
function buildTimeSlots(): TimeSlot[] {
  const slots: TimeSlot[] = []
  const startMins = 8 * 60        // 08:00 (garage opens at 8am)
  const endMins   = 20 * 60 + 30  // 20:30
  const fmt = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  for (let m = startMins; m < endMins; m += 30) {
    const start = fmt(m)
    const end = fmt(m + 30)
    slots.push({
      id: `${start}-${end}`,
      label: `${start} - ${end}`,
      startTime: start,
      endTime: end,
    })
  }
  return slots
}
export const TIME_SLOTS: TimeSlot[] = buildTimeSlots()

export const WORK_TYPES = [
  'Oil Service',          'Pre-MOT Checks',
  'Diagnostics',          'Tyres',
  'Brake Discs',          'Driveshafts',
  'Clutch & Flywheel',    'Timing Belt',
  'Coolant/Cooling System', 'DPF Clean',
  'Battery',              'Alternator',
  'Starter Motor',        'Lights/Bulbs',
  'Windscreen',           'Mirrors',
  'Locks/Doors',          'Ply Lining',
  'Reversing Sensors',    'Pre-Delivery Inspection',
]

// ─── Modal State Interface ────────────────────────────────────────────────────
interface ModalStates {
  showDeleteConfirm: boolean
  showTimeSlotAlert: boolean
  showErrorAlert: boolean
  showSuccessAlert: boolean
  showServiceCompletionModal: boolean
  showServiceBayModal: boolean
  errorMessage: string
  successMessage: string
  deleteBookingId: string | null
  alertMessage: string
  completionBooking: ServiceBooking | null
  completionCallback: {
    onConfirm: () => void
    onCancel: () => void
  } | null
  serviceBayDecision: {
    bookingData: any | null
    conflictingBookings: ServiceBooking[]
    availableBay: number
    onConfirm: (useBay: number) => void
    onCancel: () => void
  } | null
}

// ─── Upcoming mini-list item ──────────────────────────────────────────────────
function UpcomingItem({
  booking,
  onClick,
  bayNames,
}: {
  booking: ServiceBooking
  onClick: () => void
  bayNames?: string[]
}) {
  const t = useT()
  const { locale } = useLang()
  const date = new Date(booking.date + 'T00:00:00')
  const dayNum = date.getDate()
  const monthShort = date.toLocaleDateString(locale, { month: 'short' })
  // 🕐 Multi-slot aware: when span > 1 we show "08:30 → 5 slots" so the
  // tight upcoming row still hints at the full duration.
  const upcomingSpan = Math.max(1, booking.slotCount ?? 1)
  const startTime = booking.timeSlot?.split('-')[0]?.trim() || ''
  const time = booking.isExternalProvider
    ? (booking.externalProvider?.customTime || t('serviceBookings.content.upcomingExternalAllDay'))
    : upcomingSpan > 1
      ? t('serviceBookings.content.upcomingSlotsSuffix', { startTime, count: upcomingSpan })
      : startTime
  const location = booking.isExternalProvider
    ? (booking.externalProvider?.garageName || t('serviceBookings.content.upcomingLocationExternal'))
    : bayLabel(bayNames, booking.serviceBay ?? 1, t('serviceBookings.content.upcomingLocationBay', { bay: booking.serviceBay ?? 1 }))
  const work = localizeWorkRequired(t, booking.workRequired, t('serviceBookings.workFallback.service'))

  // 👤 Inline mechanic quick-assign. The select uses the same useMechanics
  // hook the modal uses, and writes via updateBooking. stopPropagation keeps
  // the click from bubbling to the row's onClick (which opens the edit modal).
  const { mechanics } = useMechanics()
  const { updateBooking } = useServiceBookings()
  const handleAssignChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    e.stopPropagation()
    if (!booking.id) return
    const id = e.target.value
    if (!id) {
      await updateBooking(booking.id, {
        assignedMechanicId: null,
        assignedMechanicName: null,
      })
      return
    }
    const picked = mechanics.find(m => m.uid === id)
    await updateBooking(booking.id, {
      assignedMechanicId: id,
      assignedMechanicName: picked?.displayName || picked?.email || 'Unknown',
    })
  }

  return (
    <div
      className="flex items-center gap-3 py-2.5 border-b border-gray-100 dark:border-gray-700 last:border-0 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg px-1 transition-colors"
      onClick={onClick}
    >
      {/* Date badge */}
      <div className="flex-shrink-0 w-9 text-center">
        <div className="text-base font-bold tabular-nums text-[#012619] dark:text-white leading-none">{dayNum}</div>
        <div className="text-xs text-[#5b6f65] dark:text-gray-400 leading-none mt-1">{monthShort}</div>
      </div>

      {/* Details */}
      <div className="flex-1 min-w-0 overflow-hidden">
        <div className="flex items-center gap-1.5 mb-0.5">
          <Plate reg={booking.registration} size="sm" />
        </div>
        <div className="text-[13px] text-[#4a5e54] dark:text-gray-300 truncate">{work}</div>
        {/* Garage name — bold purple, truncated, only for external */}
        {booking.isExternalProvider && booking.externalProvider?.garageName && (
          <div className="text-xs font-bold text-purple-700 dark:text-purple-300 truncate mt-0.5 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-500 flex-shrink-0" />
            {booking.externalProvider.garageName}
          </div>
        )}
        {/* 👤 Mechanic quick-assign — only renders if the org has at least
            one mechanic. Click handlers stop propagation so the row's
            modal-open onClick doesn't fire when the select is interacted with. */}
        {mechanics.length > 0 && (
          <select
            value={booking.assignedMechanicId || ''}
            onChange={handleAssignChange}
            onClick={e => e.stopPropagation()}
            className="mt-1 text-xs px-1.5 py-1 rounded-md border border-[#dfe7e3] dark:border-gray-600 bg-white dark:bg-gray-800 text-[#4a5e54] dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-[#025940]/40 max-w-full"
            title={booking.assignedMechanicName ? t('serviceBookings.content.upcomingMechanicAssignedTitle', { name: booking.assignedMechanicName }) : t('serviceBookings.content.upcomingAssignMechanicTitle')}
          >
            <option value="">{t('serviceBookings.content.upcomingUnassignedPlaceholder')}</option>
            {booking.assignedMechanicId &&
              !mechanics.some(m => m.uid === booking.assignedMechanicId) && (
                <option value={booking.assignedMechanicId}>
                  {booking.assignedMechanicName || t('serviceBookings.content.upcomingFormerMechanic')}
                </option>
              )}
            {mechanics.map(m => (
              <option key={m.uid} value={m.uid}>
                {m.displayName || m.email}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Time + location — hide location for external (already shown above) */}
      <div className="flex-shrink-0 text-right min-w-0 max-w-[56px]">
        <div className="text-[13px] font-semibold tabular-nums text-[#012619] dark:text-gray-200 truncate">{time}</div>
        {!booking.isExternalProvider && (
          <div className="text-xs text-[#5b6f65] dark:text-gray-400 truncate">{location}</div>
        )}
      </div>
    </div>
  )
}

// ─── Compact mini calendar (right panel) ─────────────────────────────────────
function MiniCalendar({
  selectedDate,
  bookings,
  onDateSelect,
  focusDate,
}: {
  selectedDate: Date
  bookings: ServiceBooking[]
  onDateSelect: (date: Date) => void
  focusDate?: Date | null
}) {
  const t = useT()
  const [viewDate, setViewDate] = useState(
    () => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1)
  )

  // When parent passes a new focusDate (from search), jump to that month
  useEffect(() => {
    if (focusDate) {
      setViewDate(new Date(focusDate.getFullYear(), focusDate.getMonth(), 1))
    }
  }, [focusDate])

  const monthNames = [
    t('serviceBookings.month.january'), t('serviceBookings.month.february'),
    t('serviceBookings.month.march'), t('serviceBookings.month.april'),
    t('serviceBookings.month.may'), t('serviceBookings.month.june'),
    t('serviceBookings.month.july'), t('serviceBookings.month.august'),
    t('serviceBookings.month.september'), t('serviceBookings.month.october'),
    t('serviceBookings.month.november'), t('serviceBookings.month.december'),
  ]
  const dayNames = [
    t('serviceBookings.miniCalDay.su'), t('serviceBookings.miniCalDay.mo'),
    t('serviceBookings.miniCalDay.tu'), t('serviceBookings.miniCalDay.we'),
    t('serviceBookings.miniCalDay.th'), t('serviceBookings.miniCalDay.fr'),
    t('serviceBookings.miniCalDay.sa'),
  ]

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  // Build booking count map
  const bookingCountMap = useMemo(() => {
    const map: Record<string, number> = {}
    bookings.forEach(b => {
      if (b.status === 'cancelled' || b.carriedForward) return
      if (!map[b.date]) map[b.date] = 0
      map[b.date]++
    })
    return map
  }, [bookings])

  const cells: (number | null)[] = []
  for (let i = 0; i < firstDay; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  return (
    <div className={`${PANEL} p-4`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <span className="text-[15px] font-bold text-[#012619] dark:text-white">
          {monthNames[month]} {year}
        </span>
        <div className="flex gap-1">
          <button
            onClick={() => setViewDate(new Date(year, month - 1, 1))}
            className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5 text-gray-500" />
          </button>
          <button
            onClick={() => setViewDate(new Date(year, month + 1, 1))}
            className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
          </button>
        </div>
      </div>

      {/* Day headers */}
      <div className="grid grid-cols-7 gap-0.5 mb-1">
        {dayNames.map(d => (
          <div key={d} className="text-center text-xs text-[#5b6f65] dark:text-gray-400 py-0.5">{d}</div>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((day, idx) => {
          if (!day) return <div key={`empty-${idx}`} />

          const cellDate = new Date(year, month, day)
          cellDate.setHours(0, 0, 0, 0)
          const dateStr = toDateStr(cellDate)
          const isToday = cellDate.getTime() === today.getTime()
          const isSelected = cellDate.toDateString() === selectedDate.toDateString()
          const count = bookingCountMap[dateStr] || 0
          const hasBookings = count > 0

          return (
            <button
              key={day}
              onClick={() => onDateSelect(cellDate)}
              className={`
                relative flex flex-col items-center justify-center h-8 w-full rounded-lg text-[13px] tabular-nums font-medium
                transition-all duration-150
                ${isSelected
                  ? 'bg-[#025940] text-white shadow-md'
                  : isToday
                  ? 'bg-[#b3f243] text-[#012619] font-bold shadow-sm'
                  : hasBookings
                  ? 'hover:bg-[#025940]/10 text-gray-800 dark:text-gray-200'
                  : 'hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-400'
                }
              `}
            >
              <span>{day}</span>
              {hasBookings && !isSelected && (
                <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#025940] dark:bg-[#72A68E]" />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────
export function ServiceBookingsContent() {
  const t = useT()
  const { user } = useAuth()
  const { vehicles, loading: fleetLoading } = useFleetData()
  const { checkedInVehicles } = useYardData()
  const { returnFromGarage } = useVehicleTransfers()
  const g = useGarageT()
  const {
    bookings,
    organizationId,
    loading: bookingsLoading,
    error,
    createBooking,
    updateBooking,
    deleteBooking,
    checkInToGarage,
    markAsCompleted,
    refreshBookings
  } = useServiceBookings()

  const { branches, loading: branchesLoading } = useBranches()
  // Customers used for the workshop blocks + details modal — looked up by
  // phone so we can show each customer's saved "preferred notes" inline.
  const { customers } = useCustomers()

  // 🛠️ Resolve the user's current branch from the URL (?branch=slug). Falls
  // back to the org's main branch when no slug is set or unknown. The bay
  // count from this branch caps how many bookings can share a time slot —
  // passed down to the modal and used by the conflict-handling logic below.
  const searchParams = useSearchParams()
  const branchSlugParam = searchParams?.get('branch') || 'main'
  const currentBranch = useMemo(() => {
    if (branches.length === 0) return null
    const direct = branches.find(b => b.slug === branchSlugParam)
    if (direct) return direct
    return branches.find(b => b.isMain) || branches[0] || null
  }, [branches, branchSlugParam])
  const currentBayCount =
    currentBranch?.serviceBayCount ?? DEFAULT_SERVICE_BAY_COUNT
  // Custom bay names for the current branch (display only). Index 0 = bay 1.
  const currentBayNames = currentBranch?.serviceBayNames

  // Branch name for subtitle + admin role gate for the Working Report button.
  // Both come from the same profile fetch so we don't pay for two reads.
  const [branchName, setBranchName] = useState<string>('')
  const [userRole, setUserRole] = useState<'admin' | 'member' | 'mechanic' | 'garage_manager' | null>(null)
  // Owner / Garage Manager may add / edit / reschedule / delete bookings;
  // regular admins keep operational actions only.
  const { canManageBookings } = usePermissions()
  useEffect(() => {
    if (!user?.uid) return
    userProfileService.getProfile(user.uid).then(p => {
      if (p?.role) setUserRole(p.role)
      if (branches.length > 0) {
        const mainBranch = branches.find(b => b.isMain)
        setBranchName(mainBranch?.name || '')
      }
    }).catch(() => {})
  }, [user?.uid, branches])
  // Admin OR Garage Manager for VISIBILITY (working report, admin-only bits).
  // Structural write actions remain gated by canManageBookings above.
  const isAdmin = isAdminRole(userRole)

  // 📊 Working Report modal — admin-only.
  const [showWorkingReport, setShowWorkingReport] = useState(false)

  // ─── State ─────────────────────────────────────────────────────────────────
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0); return d
  })
  // selectedDateForModal is the date passed to the booking modal (can be null for "no date pre-selected")
  const [selectedDateForModal, setSelectedDateForModal] = useState<Date | null>(null)
  const [showBookingModal, setShowBookingModal] = useState(false)
  const [editingBooking, setEditingBooking] = useState<ServiceBooking | null>(null)
  const [viewMode, setViewMode] = useState<'today' | 'upcoming' | 'calendar' | 'history'>('today')
  const [upcomingFilter, setUpcomingFilter] = useState<UpcomingFilter>('all')
  const [historyStatus, setHistoryStatus] = useState<HistoryStatus>('all')
  // 🏭 Workshop schedule filters. Kept separate from the booking
  // workspace's filters so switching between the two modes doesn't
  // cross-contaminate.
  const [workshopBayFilter, setWorkshopBayFilter] = useState<number | 'all'>('all')
  const [workshopMechanicFilter, setWorkshopMechanicFilter] = useState<string | 'all'>('all')
  const [workshopPartsFilter, setWorkshopPartsFilter] = useState<PartsStatus | 'all'>('all')
  // 🗓️ How the Workshop tab shows a day: bay schedule, week, or list. Week is
  // a tablet/desktop planning overview — never shown on phones (<768px).
  // isWideScreen tracks the breakpoint so resizing down snaps back to day.
  const [workshopTabView, setWorkshopTabView] = useState<WorkshopTabView>('day')
  const [isWideScreen, setIsWideScreen] = useState(true)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(min-width: 768px)')
    const apply = () => {
      setIsWideScreen(mq.matches)
      if (!mq.matches) setWorkshopTabView(v => (v === 'week' ? 'day' : v))
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])
  // 🆕 Workspace mode replaces the booking modal for the create flow.
  // 'browse' = normal page (Workshop / Upcoming / Calendar / History).
  // 'new-booking' = the 3-column workspace (form + grid).
  // The workspace also handles EDIT now — when workspaceEditingBooking is
  // set the form prefills from it (minus the slot, which the user re-picks
  // by clicking the grid).
  const [pageMode, setPageMode] = useState<'browse' | 'new-booking'>('browse')
  const [workspaceEditingBooking, setWorkspaceEditingBooking] = useState<ServiceBooking | null>(null)
  // What a new booking starts with: the vehicle from "Book this vehicle", or the
  // slots picked on the workshop schedule.
  const [prefill, setPrefill] = useState<{ id: number; vehicle?: PrefillVehicle; slot?: SlotPick } | null>(null)
  // When set, the workspace is in CARRY-OVER mode for this (original) booking:
  // saving re-dates the same row and banks its slots so the invoice totals every
  // day. Holds the original so the banking uses its pre-move slot count.
  const [carryOverBooking, setCarryOverBooking] = useState<ServiceBooking | null>(null)
  // Read-only details modal that workshop block clicks open. From there the
  // user picks Edit (→ workspace edit mode) or Delete (→ confirmation).
  const [detailsBooking, setDetailsBooking] = useState<ServiceBooking | null>(null)
  // 🛞 Internal-only odometer prompt shown before completing a workshop job.
  const [mileagePromptBooking, setMileagePromptBooking] = useState<ServiceBooking | null>(null)
  const [mileageInput, setMileageInput] = useState('')
  // 🧩 Final parts review opened from the completion prompt (same JobPartsModal
  // used live on the card) — lets staff confirm/add the job's parts before
  // completing. Purely additive: never blocks completion.
  const [showCompletionParts, setShowCompletionParts] = useState(false)
  // Free slots picked on the workshop schedule, waiting for the user to choose
  // between a booking and a break. Nothing is saved until they do.
  const [slotPick, setSlotPick] = useState<SlotPick | null>(null)
  const [searchReg, setSearchReg] = useState('')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [miniCalendarFocusDate, setMiniCalendarFocusDate] = useState<Date | null>(null)

  // Calendar ref for navigation
  const calendarRef = useRef<ServiceCalendarRef>(null)

  // ─── Modal States ───────────────────────────────────────────────────────────
  const [modalStates, setModalStates] = useState<ModalStates>({
    showDeleteConfirm: false,
    showTimeSlotAlert: false,
    showErrorAlert: false,
    showSuccessAlert: false,
    showServiceCompletionModal: false,
    showServiceBayModal: false,
    errorMessage: '',
    successMessage: '',
    deleteBookingId: null,
    alertMessage: '',
    completionBooking: null,
    completionCallback: null,
    serviceBayDecision: null
  })

  // ─── Merge bookings with garage vehicles ────────────────────────────────────
  // ✅ PRESERVED: Exact same logic as original
  const mergedBookings = useMemo(() => {
    const existingBookingIds = new Set(bookings.map(b => b.id))

    const garageVehicles = (checkedInVehicles || [])
      .filter(v => {
        if (v.transferStatus !== 'at_external_garage') return false
        if (v.serviceBookingId && existingBookingIds.has(v.serviceBookingId)) {
          logger.log(`⏭️ Skipping fake booking for ${v.registration} - real booking ${v.serviceBookingId} exists`)
          return false
        }
        return true
      })
      .map(v => ({
        id: `garage-${v.id}`,
        date: new Date().toISOString().split('T')[0],
        registration: v.registration,
        make: v.make || '',
        model: v.model || '',
        workRequired: 'At External Garage',
        notes: v.externalGarageName ? `Currently at ${v.externalGarageName}` : 'At external garage',
        status: 'checked_in_to_garage' as const,
        isExternalProvider: true,
        externalProvider: {
          garageName: v.externalGarageName || 'External Garage',
          garageId: v.externalGarageName || ''
        },
        isCustomVehicle: false,
        organizationId: v.organizationId || '',
        createdBy: v.checkedOutToGarageBy || '',
        createdByName: v.checkedOutToGarageByName || '',
        createdAt: v.checkedOutToGarageAt || new Date(),
        serviceBay: 1,
        isGarageVehicle: true
      }))

    return [...bookings, ...garageVehicles] as ServiceBooking[]
  }, [bookings, checkedInVehicles])

  // ─── Set up modal handler for useServiceBookings hook ──────────────────────
  // ✅ PRESERVED: Exact same logic as original
  useEffect(() => {
    const modalHandler = {
      showConfirmation: (options: {
        title: string
        message: string
        onConfirm: () => void
        onCancel?: () => void
        confirmText?: string
        cancelText?: string
        variant?: 'default' | 'danger' | 'warning'
      }) => {
        if (options.title === 'Service Completed') {
          const booking = mergedBookings.find(b => options.message.includes(b.registration))
          if (booking) {
            setModalStates(prev => ({
              ...prev,
              showServiceCompletionModal: true,
              completionBooking: booking,
              completionCallback: {
                onConfirm: options.onConfirm,
                onCancel: options.onCancel || (() => {})
              }
            }))
          }
        } else {
          if (options.title.includes('Delete')) {
            setModalStates(prev => ({
              ...prev,
              showDeleteConfirm: true,
              deleteBookingId: 'temp'
            }))
          }
        }
      },
      showAlert: (options: {
        title: string
        message: string
        variant?: 'success' | 'error' | 'info'
      }) => {
        if (options.variant === 'error') {
          setModalStates(prev => ({ ...prev, errorMessage: options.message, showErrorAlert: true }))
        } else if (options.variant === 'success') {
          setModalStates(prev => ({ ...prev, successMessage: options.message, showSuccessAlert: true }))
        }
      }
    }

    setServiceBookingsModalHandler(modalHandler)

    return () => {
      setServiceBookingsModalHandler({ showConfirmation: () => {}, showAlert: () => {} })
    }
  }, [mergedBookings])

  // ─── Modal helper functions ─────────────────────────────────────────────────
  const showError = (message: string) =>
    setModalStates(prev => ({ ...prev, errorMessage: message, showErrorAlert: true }))

  const showSuccess = (message: string) =>
    setModalStates(prev => ({ ...prev, successMessage: message, showSuccessAlert: true }))

  const showTimeSlotConflict = (message: string) =>
    setModalStates(prev => ({ ...prev, alertMessage: message, showTimeSlotAlert: true }))

  const closeError = () =>
    setModalStates(prev => ({ ...prev, showErrorAlert: false, errorMessage: '' }))

  const closeSuccess = () =>
    setModalStates(prev => ({ ...prev, showSuccessAlert: false, successMessage: '' }))

  const closeTimeSlotAlert = () =>
    setModalStates(prev => ({ ...prev, showTimeSlotAlert: false, alertMessage: '' }))

  // ─── Service Bay Logic ──────────────────────────────────────────────────────
  // 🛠️ Cap-aware + multi-slot aware. Walks bays 1..currentBayCount and
  // returns the lowest one that's free across **every** slot the booking
  // would occupy. Returns `null` when no bay is free across the full span
  // (caller must refuse the booking with a clear message).
  //
  // `excludeBookingId` is critical when editing: the booking being edited
  // shouldn't count against itself, otherwise extending its own span makes
  // it look like the slot is double-booked.
  const getNextAvailableBay = (
    date: string,
    timeSlot: string,
    excludeBookingId?: string,
    slotCount: number = 1,
  ): number | null => {
    // Build the requested slot range by walking forward N slots from start.
    const startIdx = TIME_SLOTS.findIndex(s => s.id === timeSlot)
    const span = Math.max(1, slotCount)
    const requestedSlotIds: string[] =
      startIdx >= 0
        ? TIME_SLOTS.slice(startIdx, startIdx + span).map(s => s.id)
        : [timeSlot]

    // Collect every bay that's busy in ANY slot of the range. Other bookings
    // contribute their own range to the busy set (multi-slot aware via
    // bookingCoversSlot).
    const busy = new Set<number>()
    for (const b of mergedBookings) {
      if (b.id === excludeBookingId) continue
      if (b.date !== date) continue
      if (b.status === 'cancelled' || b.isExternalProvider || b.carriedForward) continue
      const bay = b.serviceBay || 1
      const overlaps = requestedSlotIds.some(slotId => bookingCoversSlot(b, slotId))
      if (overlaps) busy.add(bay)
    }

    for (let bay = 1; bay <= currentBayCount; bay++) {
      if (!busy.has(bay)) return bay
    }
    return null
  }

  const showServiceBayConfirmation = (
    bookingData: any,
    conflictingBookings: ServiceBooking[],
    availableBay: number,
    onConfirm: (useBay: number) => void,
    onCancel: () => void
  ) => {
    setModalStates(prev => ({
      ...prev,
      showServiceBayModal: true,
      serviceBayDecision: { bookingData, conflictingBookings, availableBay, onConfirm, onCancel }
    }))
  }

  // ─── Booking Handlers ───────────────────────────────────────────────────────

  // Calendar date click → open new booking modal for that specific date
  const handleDateSelect = (date: Date) => {
    setSelectedDate(date)
    setSelectedDateForModal(date)
    setEditingBooking(null)
    setShowBookingModal(true)
  }

  // Every way of changing tab goes through here, so an open search or booking
  // form never hides the tab that was asked for.
  const openTab = (tab: typeof viewMode) => {
    setSearchReg('')
    setPageMode('browse')
    setViewMode(tab)
  }

  const openUpcoming = (filter: UpcomingFilter) => {
    setUpcomingFilter(filter)
    openTab('upcoming')
  }

  // Show one day in the Workshop tab, on the schedule.
  const showWorkshopDay = (date: Date) => {
    const day = new Date(date)
    day.setHours(0, 0, 0, 0)
    setSelectedDate(day)
    setMiniCalendarFocusDate(new Date(day.getFullYear(), day.getMonth(), 1))
    setWorkshopTabView('day')
    openTab('today')
  }

  // "Open this day" on a history row. The list shows external jobs too, which
  // have no place on the bay schedule. In the calendar, stay there and keep the
  // search so the matching days remain highlighted.
  const handleOpenDay = (dateStr: string) => {
    const date = parseDateStr(dateStr)
    if (pageMode === 'browse' && viewMode === 'calendar' && calendarRef.current) {
      calendarRef.current.navigateToDate(date)
      return
    }
    showWorkshopDay(date)
    setWorkshopTabView('list')
  }

  // Every way into a NEW booking goes through here, so nothing is left over from
  // an earlier edit or an earlier half-started booking.
  const openNewBooking = (start: { vehicle?: PrefillVehicle; slot?: SlotPick } = {}) => {
    setWorkspaceEditingBooking(null)
    setEditingBooking(null)
    setCarryOverBooking(null)
    setPrefill({ id: Date.now(), ...start })
    setSearchReg('')
    setPageMode('new-booking')
  }

  // How many slots in a row are free in that bay from the picked start.
  const freeSlotsFrom = ({ bay, timeSlot }: SlotPick) => {
    const dateStr = toDateStr(selectedDate)
    const inBay = mergedBookings.filter(b =>
      b.date === dateStr && b.status !== 'cancelled' && !b.isExternalProvider && b.serviceBay === bay)
    const start = TIME_SLOTS.findIndex(s => s.id === timeSlot)
    const taken = TIME_SLOTS.findIndex((s, i) => i > start && inBay.some(b => bookingCoversSlot(b, s.id)))
    return (taken === -1 ? TIME_SLOTS.length : taken) - start
  }

  // ✅ PRESERVED: Full create with service bay conflict detection (exact same as original)
  const handleCreateBooking = async (
    bookingData: Omit<
      ServiceBooking,
      'id' | 'createdAt' | 'updatedAt' | 'organizationId' | 'createdBy' | 'createdByName'
    >
  ) => {
    if (!user) return false
    if (!canManageBookings) { toast.error(t('serviceBookings.perm.managerOnly')); return false }

    if (!bookingData.isExternalProvider) {
      // 🕐 Multi-slot + bay-aware conflict scan. The user picked a bay on
      // the workshop grid (or the form's bay buttons), so a "conflict"
      // only exists when ANOTHER booking is on THAT SAME BAY at any slot
      // in the requested range. Bookings on a different bay at the same
      // time are fine — that's what extra bays are for.
      const requestedSpan = Math.max(1, bookingData.slotCount ?? 1)
      const requestedStartIdx = TIME_SLOTS.findIndex(s => s.id === bookingData.timeSlot)
      const requestedSlotIds = requestedStartIdx >= 0
        ? TIME_SLOTS.slice(requestedStartIdx, requestedStartIdx + requestedSpan).map(s => s.id)
        : [bookingData.timeSlot]

      const requestedBay =
        typeof bookingData.serviceBay === 'number' && bookingData.serviceBay >= 1
          ? bookingData.serviceBay
          : 1

      const conflictingBookings = mergedBookings.filter(
        b => b.date === bookingData.date &&
             b.status !== 'cancelled' &&
             !b.isExternalProvider &&
             !b.carriedForward &&
             (b.serviceBay || 1) === requestedBay &&
             requestedSlotIds.some(sid => bookingCoversSlot(b, sid))
      )

      if (conflictingBookings.length > 0) {
        const nextBay = getNextAvailableBay(
          bookingData.date,
          bookingData.timeSlot,
          undefined,
          requestedSpan,
        )

        // 🛠️ Slot full — every bay in the branch's cap is occupied across
        // at least one slot in the requested range. Refuse the booking
        // with a clear message instead of inventing bay N+1.
        if (nextBay === null) {
          showError(
            t('serviceBookings.content.errAllBaysOccupied', {
              count: currentBayCount,
              range: requestedSpan === 1
                ? t('serviceBookings.content.rangeSelectedSlot')
                : t('serviceBookings.content.rangeMultiSlot', { count: requestedSpan }),
            }),
          )
          return false
        }

        return new Promise<boolean>((resolve) => {
          showServiceBayConfirmation(
            bookingData,
            conflictingBookings,
            nextBay,
            async (bayNumber: number) => {
              try {
                await createBooking({
                  ...bookingData,
                  serviceBay: bayNumber,
                  organizationId: user.uid,
                  createdBy: user.uid,
                  createdByName: user.displayName || user.email || 'Unknown User',
                  createdAt: new Date(),
                  status: 'scheduled'
                })
                setShowBookingModal(false)
                setSelectedDateForModal(null)
                setModalStates(prev => ({ ...prev, showServiceBayModal: false, serviceBayDecision: null }))
                showSuccess(t('serviceBookings.content.createSuccessWithBay', { bay: bayNumber }))
                resolve(true)
              } catch (err) {
                logger.error('Error creating booking:', err)
                showError(
                  (err as { code?: string })?.code === '23505'
                    ? t('serviceBookings.content.errDuplicateSlot')
                    : t('serviceBookings.content.createError'),
                )
                resolve(false)
              }
            },
            () => {
              setModalStates(prev => ({ ...prev, showServiceBayModal: false, serviceBayDecision: null }))
              resolve(false)
            }
          )
        })
      }
    }

    try {
      // Respect the bay picked on the workshop grid. Only fall back to
      // bay 1 when the booking has no bay (legacy modal path or external).
      const bayToSave =
        typeof bookingData.serviceBay === 'number' && bookingData.serviceBay >= 1
          ? bookingData.serviceBay
          : 1
      await createBooking({
        ...bookingData,
        serviceBay: bayToSave,
        organizationId: user.uid,
        createdBy: user.uid,
        createdByName: user.displayName || user.email || 'Unknown User',
        createdAt: new Date(),
        status: 'scheduled'
      })
      setShowBookingModal(false)
      setSelectedDateForModal(null)
      showSuccess(t('serviceBookings.content.createSuccess'))
      return true
    } catch (err) {
      logger.error('Error creating booking:', err)
      showError(
        (err as { code?: string })?.code === '23505'
          ? t('serviceBookings.content.errDuplicateSlot')
          : t('serviceBookings.content.createError'),
      )
      return false
    }
  }

  // edit button → open modal (structural edit — owner / Garage Manager only)
  const handleEditBooking = (booking: ServiceBooking) => {
    if (!canManageBookings) { toast.error(t('serviceBookings.perm.managerOnly')); return }
    setEditingBooking(booking)
    setSelectedDateForModal(new Date(booking.date + 'T00:00:00'))
    setShowBookingModal(true)
  }

  // ⏭️ Carry over → open the workshop booking view on the NEXT day (default
  // tomorrow, freely changeable) with this vehicle pre-loaded. Saving re-dates
  // the SAME booking and banks its slots (see handleWorkspaceUpdate) so the
  // invoice totals every day. Owner / Garage Manager only.
  const handleCarryOver = (booking: ServiceBooking) => {
    if (!canManageBookings) { toast.error(t('serviceBookings.perm.managerOnly')); return }
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1)
    const tYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    setCarryOverBooking(booking)
    setSelectedDate(d)                                   // grid opens on tomorrow
    // editingBooking keeps the ORIGINAL date so the update's conflict check sees
    // the move; the form prefills tomorrow via workspaceEditingBooking.
    setEditingBooking(booking)
    setWorkspaceEditingBooking({ ...booking, date: tYmd })
    setPageMode('new-booking')
    setDetailsBooking(null)
    toast.success(t('serviceBookings.carryOver.entered', { reg: booking.registration || '' }))
  }

  // ✅ PRESERVED: Full update with service bay conflict detection (exact same as original)
  const handleUpdateBooking = async (
    bookingData: Omit<
      ServiceBooking,
      'id' | 'createdAt' | 'updatedAt' | 'organizationId' | 'createdBy' | 'createdByName'
    >
  ) => {
    if (!editingBooking?.id) return false

    if (!bookingData.isExternalProvider) {
      // 🛠️ If the user didn't move the booking to a different date/slot AND
      // the span is unchanged, there's no bay re-allocation needed — preserve
      // the existing bay and skip both the "full" check and the confirmation
      // modal entirely.
      const slotUnchanged =
        bookingData.date === editingBooking.date &&
        bookingData.timeSlot === editingBooking.timeSlot &&
        (bookingData.slotCount ?? 1) === (editingBooking.slotCount ?? 1) &&
        editingBooking.isExternalProvider === bookingData.isExternalProvider

      // 🕐 Multi-slot + bay-aware conflict scan. The user explicitly picked
      // a bay on the workshop grid, so a "conflict" only exists when
      // ANOTHER booking is on THAT SAME BAY at any slot in the requested
      // range. Bookings on other bays at the same time are NOT conflicts —
      // that's the whole point of having multiple bays.
      const requestedSpan = Math.max(1, bookingData.slotCount ?? 1)
      const requestedStartIdx = TIME_SLOTS.findIndex(s => s.id === bookingData.timeSlot)
      const requestedSlotIds = requestedStartIdx >= 0
        ? TIME_SLOTS.slice(requestedStartIdx, requestedStartIdx + requestedSpan).map(s => s.id)
        : [bookingData.timeSlot]

      const requestedBay =
        typeof bookingData.serviceBay === 'number' && bookingData.serviceBay >= 1
          ? bookingData.serviceBay
          : (editingBooking.serviceBay || 1)

      const conflictingBookings = mergedBookings.filter(
        b => b.id !== editingBooking.id &&
             b.date === bookingData.date &&
             b.status !== 'cancelled' &&
             !b.isExternalProvider &&
             !b.carriedForward &&
             (b.serviceBay || 1) === requestedBay &&
             requestedSlotIds.some(sid => bookingCoversSlot(b, sid))
      )

      if (!slotUnchanged && conflictingBookings.length > 0) {
        // Bay the user wanted is taken — find any free alternative.
        const nextBay = getNextAvailableBay(
          bookingData.date,
          bookingData.timeSlot,
          editingBooking.id,
          requestedSpan,
        )

        // 🛠️ Slot full across every bay — refuse the update.
        if (nextBay === null) {
          showError(
            t('serviceBookings.content.errAllBaysOccupied', {
              count: currentBayCount,
              range: requestedSpan === 1
                ? t('serviceBookings.content.rangeSelectedSlot')
                : t('serviceBookings.content.rangeMultiSlot', { count: requestedSpan }),
            }),
          )
          return false
        }

        return new Promise<boolean>((resolve) => {
          showServiceBayConfirmation(
            bookingData,
            conflictingBookings,
            nextBay,
            async (bayNumber: number) => {
              try {
                await updateBooking(editingBooking.id, {
                  ...bookingData,
                  serviceBay: bayNumber
                })
                setShowBookingModal(false)
                setEditingBooking(null)
                setSelectedDateForModal(null)
                setModalStates(prev => ({ ...prev, showServiceBayModal: false, serviceBayDecision: null }))
                showSuccess(t('serviceBookings.content.updateSuccessWithBay', { bay: bayNumber }))
                resolve(true)
              } catch (err) {
                logger.error('Error updating booking:', err)
                showError(
                  (err as { code?: string })?.code === '23505'
                    ? t('serviceBookings.content.errDuplicateSlot')
                    : t('serviceBookings.content.updateError'),
                )
                resolve(false)
              }
            },
            () => {
              setModalStates(prev => ({ ...prev, showServiceBayModal: false, serviceBayDecision: null }))
              resolve(false)
            }
          )
        })
      }
    }

    try {
      // Respect the bay the user picked on the grid. Falls back to the
      // booking's existing bay only when serviceBay isn't supplied (legacy
      // modal path or external provider).
      const bayToSave =
        typeof bookingData.serviceBay === 'number' && bookingData.serviceBay >= 1
          ? bookingData.serviceBay
          : (editingBooking.serviceBay || 1)
      await updateBooking(editingBooking.id, {
        ...bookingData,
        serviceBay: bayToSave,
      })
      setShowBookingModal(false)
      setEditingBooking(null)
      setSelectedDateForModal(null)
      showSuccess(t('serviceBookings.content.updateSuccess'))
      return true
    } catch (err) {
      logger.error('Error updating booking:', err)
      showError(
        (err as { code?: string })?.code === '23505'
          ? t('serviceBookings.content.errDuplicateSlot')
          : t('serviceBookings.content.updateError'),
      )
      return false
    }
  }

  // delete - Professional modal version
  // ⚠️ IMPORTANT: IDs starting with "garage-" are SYNTHETIC entries built from
  // checkedInVehicles (transferStatus === 'at_external_garage'). They have no
  // Firestore doc in serviceBookings, so we must clear the vehicle's garage
  // status via returnFromGarage instead of calling deleteBooking.
  const handleDeleteBooking = async (bookingId: string) => {
    if (!canManageBookings) { toast.error(t('serviceBookings.perm.managerOnly')); return }
    setModalStates(prev => ({ ...prev, deleteBookingId: bookingId, showDeleteConfirm: true }))
  }

  const handleDeleteConfirm = async () => {
    const bookingId = modalStates.deleteBookingId
    if (!bookingId) return

    const isSyntheticGarage = bookingId.startsWith('garage-')

    try {
      if (isSyntheticGarage) {
        // Synthetic entry — the real data is in checkedInVehicles.
        // Clear the garage status by calling returnFromGarage with the real vehicle ID.
        const vehicleId = bookingId.replace('garage-', '')
        const result = await returnFromGarage(vehicleId)
        if (!result.success) {
          throw new Error(result.message || t('serviceBookings.content.deleteErrorRemoveGarageEntry'))
        }
      } else {
        // Real Firestore serviceBookings document — delete it normally
        await deleteBooking(bookingId)
      }

      setModalStates(prev => ({ ...prev, showDeleteConfirm: false, deleteBookingId: null }))
      showSuccess(t('serviceBookings.content.deleteSuccess'))
    } catch (err) {
      logger.error('Error deleting booking:', err)
      showError(t('serviceBookings.content.deleteError'))
    }
  }

  // Check-in to garage handler
  const handleCheckInToGarage = async (booking: ServiceBooking) => {
    try {
      await checkInToGarage(booking)
      showSuccess(t('serviceBookings.checkin.successMessageNoGarage', { registration: booking.registration }))
    } catch (err) {
      logger.error('Error checking in to garage:', err)
      showError(t('serviceBookings.checkin.errorMessage'))
    }
  }

  // ✅ PRESERVED: Mark as completed with garage vehicle handling (exact same as original)
  // Shared completion finisher — used by the external/garage path and by
  // the internal mileage prompt (with or without a reading).
  const finalizeMarkCompleted = async (booking: ServiceBooking, mileage?: number) => {
    try {
      await markAsCompleted(booking, mileage)
      showSuccess(t('serviceBookings.content.completeMarkedCompletedSuccess', { registration: booking.registration }))
    } catch (err) {
      logger.error('Error marking as completed:', err)
      showError(t('serviceBookings.content.completeErrorMarkCompleted'))
    }
  }

  const handleMarkCompleted = async (booking: ServiceBooking) => {
    if ((booking as any).isGarageVehicle) {
      const vehicleId = booking.id.replace('garage-', '')
      try {
        const result = await returnFromGarage(vehicleId)
        if (result.success) {
          showSuccess(t('serviceBookings.content.completeReturnedFromGarageSuccess', { registration: booking.registration, garageName: booking.externalProvider?.garageName || t('serviceBookings.content.completeFallbackGarage') }))
        } else {
          showError(result.message || t('serviceBookings.content.completeErrorReturnFromGarage'))
        }
      } catch (err) {
        logger.error('Error returning vehicle from garage:', err)
        showError(t('serviceBookings.content.completeErrorReturnFromGarageRetry'))
      }
      return
    }
    // INTERNAL workshop job → ask for an optional odometer reading first.
    // External-provider / vehicle-at-garage completions skip the prompt (the
    // context shows its own check-back-in confirmation for those).
    const isInternal = !booking.isExternalProvider && booking.status !== 'checked_in_to_garage'
    if (isInternal) {
      setMileageInput('')
      setMileagePromptBooking(booking)
      return
    }
    await finalizeMarkCompleted(booking)
  }

  // Return from garage (from today view)
  const handleReturnFromGarage = async (booking: ServiceBooking) => {
    if ((booking as any).isGarageVehicle) {
      const vehicleId = booking.id.replace('garage-', '')
      try {
        const result = await returnFromGarage(vehicleId)
        if (result.success) {
          showSuccess(t('serviceBookings.content.returnSuccessFromGarage', { registration: booking.registration }))
        } else {
          showError(result.message || t('serviceBookings.content.returnErrorReturnVehicle'))
        }
      } catch (err) {
        showError(t('serviceBookings.content.returnErrorReturnFromGarage'))
      }
      return
    }
    await handleMarkCompleted(booking)
  }

  // modal close
  const handleCloseModal = () => {
    setShowBookingModal(false)
    setEditingBooking(null)
    setSelectedDateForModal(null)
  }

  // 🍴 Lunch break — saved straight from the slot sheet, no form. The grid and
  // the sheet's length buttons only allow free slots, so the bay-conflict modal
  // is skipped. Click the resulting block to delete it via the details modal.
  const handleAddLunchBreak = async (
    bay: number,
    timeSlot: string,
    slotCount: number = 1,
  ) => {
    if (!user || !timeSlot) return
    try {
      await createBooking({
        date: toDateStr(selectedDate),
        timeSlot,
        slotCount,
        serviceBay: bay,
        registration: 'LUNCH',
        make: '',
        model: '',
        workRequired: 'Lunch Break',
        isCustomVehicle: true,
        notes: '',
        status: 'scheduled' as const,
        isExternalProvider: false,
        organizationId: user.uid,
        createdBy: user.uid,
        createdByName: user.displayName || user.email || 'Unknown User',
        createdAt: new Date(),
      })
      showSuccess(t('serviceBookings.content.lunchSuccessAdded', { bay, minutes: slotCount * 30 }))
    } catch (err) {
      logger.error('Error adding lunch break:', err)
      showError(t('serviceBookings.content.lunchErrorAdd'))
    }
  }

  // Drag/resize from the workshop schedule grid. Conflict detection
  // already ran client-side in the grid (the grid wouldn't have called
  // this if the drop was red), so we update Firestore directly without
  // re-running the bay-conflict modal flow. Synthetic garage entries can't
  // be dragged — they have no real document — so guard those.
  const handleBookingDragUpdate = async (
    bookingId: string,
    changes: {
      serviceBay?: number
      timeSlot?: string
      slotCount?: number
      partsStatus?: PartsStatus
    },
  ) => {
    if (bookingId.startsWith('garage-')) return
    if (!canManageBookings) { toast.error(t('serviceBookings.perm.managerOnly')); return }
    try {
      await updateBooking(bookingId, changes)
    } catch (err) {
      logger.error('Error updating booking from drag:', err)
      showError(t('serviceBookings.content.dragUpdateError'))
    }
  }

  // Workspace edit-mode save. Delegates to handleUpdateBooking (which
  // already runs the bay-conflict pipeline + writes), then returns the
  // page to browse mode and clears the workspace edit state. The form
  // panel awaits this result and skips its post-save reset when ok=true
  // (it's pointless — the workspace has already closed).
  const handleWorkspaceUpdate = async (
    bookingData: Omit<
      ServiceBooking,
      'id' | 'createdAt' | 'updatedAt' | 'organizationId' | 'createdBy' | 'createdByName'
    >,
  ) => {
    // Carry-over mode: bank the slots the job used before this move so the
    // invoice bills the total hours across every day it ran.
    const orig = carryOverBooking
    let data = bookingData
    if (orig) {
      const banked = (orig.carriedOverSlots ?? 0) + Math.max(1, orig.slotCount ?? 1)
      data = {
        ...bookingData,
        carriedOverSlots: banked,
        carriedOverCount: (orig.carriedOverCount ?? 0) + 1,
      }
    }
    const ok = await handleUpdateBooking(data)
    if (ok) {
      // Leave a read-only "carried over" marker on the day the job left, so the
      // trail is visible. The live job (moved above) keeps all parts/hours/
      // invoice; the marker is inert (no_invoice_needed, carried_forward).
      if (orig) {
        try {
          await createBooking({
            date: orig.date,
            timeSlot: orig.timeSlot,
            registration: orig.registration,
            make: orig.make,
            model: orig.model,
            workRequired: orig.workRequired,
            isCustomVehicle: orig.isCustomVehicle,
            notes: orig.notes,
            status: orig.status,
            serviceBay: orig.serviceBay,
            slotCount: orig.slotCount,
            isExternalProvider: false,
            customerName: orig.customerName,
            customerPhone: orig.customerPhone,
            customerEmail: orig.customerEmail,
            assignedMechanicId: orig.assignedMechanicId,
            assignedMechanicName: orig.assignedMechanicName,
            carriedForward: true,
            carriedToDate: data.date,
            noInvoiceNeeded: true,
            createdBy: user?.uid || '',
            createdByName: user?.displayName || user?.email || 'Unknown',
          } as unknown as Omit<ServiceBooking, 'id'>)
        } catch (e) {
          logger.error('carry-over marker create failed (non-fatal):', e)
        }
      }
      setPageMode('browse')
      setWorkspaceEditingBooking(null)
      setCarryOverBooking(null)
      // editingBooking was already cleared by handleUpdateBooking on its
      // success path; no need to clear again.
    }
    return ok
  }

  // Refresh handler with spinner
  const handleRefresh = async () => {
    setIsRefreshing(true)
    try { await refreshBookings() } catch {} finally { setIsRefreshing(false) }
  }

  // ─── Helpers ────────────────────────────────────────────────────────────────
  const isTimeSlotAvailable = (date: string, slot: string) => {
    const conflictingBookings = mergedBookings.filter(b =>
      b.date === date &&
      b.timeSlot === slot &&
      b.status !== 'cancelled' &&
      !b.isExternalProvider
    )
    return true
  }

  const getBookingsForDate = (date: string): ServiceBooking[] =>
    mergedBookings.filter(b => b.date === date && b.status !== 'cancelled')

  // Days to highlight in the calendar while searching.
  const matchingDates = [...new Set(
    mergedBookings
      .filter(b => b.status !== 'cancelled' && regMatches(b.registration, searchReg))
      .map(b => b.date),
  )]

  // ─── Statistics ─────────────────────────────────────────────────────────────
  const todayStr = toDateStr(new Date())
  const todaysJobs = mergedBookings.filter(b =>
    b.date === todayStr && b.status !== 'cancelled' && !b.carriedForward &&
    b.registration !== LUNCH_REG && !b.id.startsWith('garage-'))
  const overdueCount = mergedBookings.filter(b => isOverdueJob(b, todayStr)).length
  const atGarageCount = mergedBookings.filter(b => isOpenJob(b) && isGarageEntry(b)).length
  // 🧾 Completed jobs awaiting an invoice (clean-slate: pre-existing completed
  // jobs were marked no_invoice_needed by migration 0040, so only jobs
  // completed from now on surface here).
  const notInvoicedBookings = mergedBookings.filter(isNotInvoiced).length

  // ⬇️ Excel download of every job still awaiting an invoice.
  const handleDownloadNotInvoiced = async () => {
    if (notInvoicedBookings === 0) { toast.info('No jobs awaiting an invoice'); return }
    try {
      const count = await exportNotInvoicedJobs(mergedBookings)
      toast.success(`Downloaded ${count} not-invoiced job${count === 1 ? '' : 's'}`)
    } catch (err) {
      logger.error('Not-invoiced export failed:', err)
      toast.error('Could not download the not-invoiced jobs')
    }
  }

  // Next few bookings for the side panel
  const upcomingBookings = mergedBookings
    .filter(b => isOpenJob(b) && b.date > todayStr)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.timeSlot || '').localeCompare(b.timeSlot || ''))
    .slice(0, 5)

  // ─── Loading state ──────────────────────────────────────────────────────────
  // Wait for branches too — the bay count comes from the current branch, so
  // rendering before they load flashes the default (2) then jumps to the real
  // count. Holding the spinner until branches are ready removes that glitch.
  if (fleetLoading || bookingsLoading || branchesLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-4 text-[#025940]" />
            <p className="text-lg font-medium text-[#0D0D0D] dark:text-white">
              {t('serviceBookings.content.loadingBookings')}
            </p>
          </div>
        </div>
      </div>
    )
  }

  // ─── Render ───────────────────────────────────────────────────────────────
  const tabs: Array<{ key: typeof viewMode; label: string; icon: typeof Wrench; count?: number }> = [
    { key: 'today', label: g('tabWorkshop'), icon: Wrench },
    { key: 'upcoming', label: t('serviceBookings.content.viewModeUpcoming'), icon: ListChecks },
    { key: 'calendar', label: t('serviceBookings.content.viewModeCalendar'), icon: CalendarDays },
    { key: 'history', label: g('tabHistory'), icon: History },
  ]
  const tiles = [
    {
      key: 'today', label: g('today'), value: todaysJobs.length,
      sub: g('statDone', { count: todaysJobs.filter(b => b.status === 'completed').length }),
      onClick: () => { showWorkshopDay(new Date()); setWorkshopTabView('list') },
    },
    {
      key: 'overdue', label: g('stillOpen'), value: overdueCount, sub: g('statOverdueSub'),
      onClick: () => openUpcoming('overdue'),
    },
    {
      key: 'garage', label: g('atGarage'), value: atGarageCount, sub: g('statGarageSub'),
      onClick: () => openUpcoming('garage'),
    },
    {
      key: 'notInvoiced', label: t('serviceBookings.invoice.notInvoiced'), value: notInvoicedBookings, sub: g('statNotInvoicedSub'),
      onClick: () => { setHistoryStatus('notInvoiced'); openTab('history') },
      onDownload: handleDownloadNotInvoiced,
    },
  ]
  const cardActions = {
    onMarkCompleted: handleMarkCompleted,
    onReturnFromGarage: handleReturnFromGarage,
    onCheckInToGarage: handleCheckInToGarage,
    onBookingEdit: handleEditBooking,
    onBookingDelete: handleDeleteBooking,
  }
  // The search takes over the page, except where that would throw work away or
  // hide the matches: a half-filled booking stays open underneath, and so does
  // the calendar with its highlighted days.
  const showSearch = regKey(searchReg).length >= MIN_REG_SEARCH
  const searchCoversPage = showSearch && pageMode === 'browse' && viewMode !== 'calendar'
  const browsing = pageMode === 'browse' && !searchCoversPage

  return (
    <div className="flex flex-col gap-4 px-4 sm:px-6 lg:px-8 pt-3 pb-8 sm:pt-6">

      {/* ── Header: title, reg search, actions ── */}
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-0 mr-auto sm:mr-0">
          <h1 className="text-xl sm:text-2xl font-bold leading-tight text-[#012619] dark:text-white truncate">
            {t('serviceBookings.content.pageTitle')}
          </h1>
          {branchName && <p className="text-sm text-[#5b6f65] dark:text-gray-400 truncate">{branchName}</p>}
        </div>

        {/* A number plate you can type into: full width on phones. */}
        <div className="order-last sm:order-none w-full sm:w-auto sm:flex-1 sm:max-w-md">
          <div className={`flex h-12 overflow-hidden rounded-xl border-2 border-[#012619] dark:border-[#72A68E] transition-colors focus-within:ring-4 focus-within:ring-[#025940]/20 dark:focus-within:ring-[#72A68E]/25 ${
            searchReg ? 'bg-[#f6d33c]' : 'bg-white dark:bg-gray-800'
          }`}>
            <span className="w-11 flex-shrink-0 flex items-center justify-center bg-[#012619] text-[#b3f243]">
              <Search className="w-5 h-5" aria-hidden />
            </span>
            <input
              type="text"
              value={searchReg}
              onChange={e => setSearchReg(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') setSearchReg('') }}
              placeholder={g('searchPlaceholder')}
              aria-label={g('searchPlaceholder')}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className={`min-w-0 flex-1 bg-transparent px-3 border-0 !shadow-none !outline-none focus:ring-0 ${
                searchReg
                  ? 'font-mono text-xl font-bold uppercase tracking-[0.06em] text-[#1a1a1a]'
                  : 'text-[15px] text-[#012619] dark:text-white placeholder:text-[#5b6f65] dark:placeholder:text-gray-400'
              }`}
            />
            {searchReg && (
              <button
                type="button"
                onClick={() => setSearchReg('')}
                aria-label={g('clearSearch')}
                className={`w-11 flex-shrink-0 flex items-center justify-center text-[#1a1a1a] hover:bg-black/10 ${FOCUS}`}
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 sm:ml-auto">
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing || bookingsLoading}
              title={t('serviceBookings.common.refresh')}
              aria-label={t('serviceBookings.common.refresh')}
              className={`h-10 w-10 inline-flex items-center justify-center rounded-xl text-[#4a5e54] dark:text-gray-300 hover:bg-[#e1eae5] dark:hover:bg-gray-700 transition-colors disabled:opacity-50 ${FOCUS}`}
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing || bookingsLoading ? 'animate-spin' : ''}`} />
            </button>
            {/* 📊 Working Report — admin-only. Hidden for members & mechanics. */}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowWorkingReport(true)}
                title={t('serviceBookings.content.workingReportButtonTitle')}
                className={`${BTN_QUIET} bg-white dark:bg-gray-800`}
              >
                <BarChart3 className="w-4 h-4" aria-hidden />
                {t('serviceBookings.content.workingReportButton')}
              </button>
            )}
          </div>
          {/* + Book — opens the workspace (form + schedule). Owner / Garage
              Manager only; the save handlers enforce the same rule. */}
          {canManageBookings && (
            <button
              type="button"
              onClick={() => {
                // Already on a new booking: keep what's been typed.
                if (pageMode === 'new-booking' && !workspaceEditingBooking) setSearchReg('')
                else openNewBooking()
              }}
              className={`h-10 px-5 inline-flex items-center gap-2 rounded-xl text-sm font-bold text-[#012619] whitespace-nowrap transition-colors ${FOCUS} ${
                pageMode === 'new-booking' ? 'bg-[#9fd93a] ring-2 ring-[#025940]/40' : 'bg-[#b3f243] hover:bg-[#9fd93a]'
              }`}
            >
              <Plus className="w-4 h-4" aria-hidden />
              {pageMode === 'new-booking' ? t('serviceBookings.content.bookButtonInProgress') : t('serviceBookings.content.bookButton')}
            </button>
          )}
          <div className="sm:hidden">
            <ToolbarKebab
              isAdmin={isAdmin}
              refreshing={isRefreshing || bookingsLoading}
              onWorkingReport={() => setShowWorkingReport(true)}
              onRefresh={handleRefresh}
              labels={{
                menu: t('serviceBookings.content.moreMenu'),
                workingReport: t('serviceBookings.content.workingReportButton'),
                refresh: t('serviceBookings.common.refresh'),
              }}
            />
          </div>
        </div>
      </header>

      {/* ── Today's numbers. Each one opens the jobs behind it. Hidden on
          phones to keep the schedule near the top. ── */}
      <div className="hidden sm:grid grid-cols-2 lg:grid-cols-4 overflow-hidden rounded-2xl border border-[#dfe7e3] dark:border-gray-700 bg-[#dfe7e3] dark:bg-gray-700 gap-px">
        {tiles.map(tile => (
          <div key={tile.key} className="relative flex items-center gap-3 px-5 py-3.5 bg-white dark:bg-gray-800 hover:bg-[#f6f9f7] dark:hover:bg-gray-700/60 transition-colors">
            <span className={`min-w-[2ch] text-[28px] font-bold leading-none tabular-nums ${
              tile.value > 0 && (tile.key === 'overdue' || tile.key === 'notInvoiced')
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-[#012619] dark:text-white'
            }`}>
              {tile.value}
            </span>
            <button type="button" onClick={tile.onClick}
              className={`min-w-0 flex-1 text-left rounded after:absolute after:inset-0 ${FOCUS}`}>
              <span className="block truncate text-sm font-semibold text-[#012619] dark:text-white">{tile.label}</span>
              <span className="block truncate text-[13px] text-[#5b6f65] dark:text-gray-400">{tile.sub}</span>
            </button>
            {tile.onDownload && (
              <button type="button" onClick={tile.onDownload}
                title={g('downloadNotInvoiced')} aria-label={g('downloadNotInvoiced')}
                className={`relative z-10 h-9 w-9 flex-shrink-0 inline-flex items-center justify-center rounded-lg text-[#025940] dark:text-[#72A68E] hover:bg-[#e4ece8] dark:hover:bg-gray-600 transition-colors ${FOCUS}`}>
                <Download className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* ── Tabs ── */}
      <nav className="flex border-b border-[#cfdad4] dark:border-gray-700 sm:gap-2" aria-label={t('serviceBookings.content.pageTitle')}>
        {tabs.map(({ key, label, icon: Icon }) => {
          const active = browsing && viewMode === key
          return (
            <button
              key={key}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => (key === 'today' ? showWorkshopDay(new Date()) : key === 'upcoming' ? openUpcoming('all') : openTab(key))}
              className={`-mb-px flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-1 sm:px-4 h-11 border-b-[3px] text-[13px] sm:text-[15px] font-semibold whitespace-nowrap transition-colors ${FOCUS} ${
                active
                  ? 'border-[#025940] dark:border-[#b3f243] text-[#012619] dark:text-white'
                  : 'border-transparent text-[#5b6f65] dark:text-gray-400 hover:text-[#012619] dark:hover:text-white hover:border-[#b9cbc2]'
              }`}
            >
              <Icon className="hidden sm:block w-4 h-4" aria-hidden />
              {label}
            </button>
          )
        })}
      </nav>

      {/* Error state */}
      {error && (
        <Card className="border-red-200 bg-red-50 dark:bg-red-900/20">
          <CardContent className="p-4 text-center">
            <p className="text-red-600 dark:text-red-400 font-medium">{error}</p>
          </CardContent>
        </Card>
      )}

      {/* ── REG SEARCH ─────────────────────────────────────────────────────── */}
      {showSearch && (
        <VehicleSearchPanel
          search={searchReg}
          organizationId={organizationId}
          vehicles={vehicles}
          bookings={mergedBookings}
          bayNames={currentBayNames}
          onOpenBooking={setDetailsBooking}
          onOpenDay={handleOpenDay}
          onBook={canManageBookings ? (vehicle) => openNewBooking({ vehicle }) : undefined}
        />
      )}

      {/* ── BOOKING WORKSPACE (create + edit) ──────────────────────────────── */}
      {pageMode === 'new-booking' && (
        <BookingWorkspace
          // Each new booking starts a fresh form.
          key={prefill?.id ?? 'blank'}
          prefillVehicle={prefill?.vehicle}
          prefillSlot={prefill?.slot}
          bookings={mergedBookings}
          vehicles={vehicles}
          bayCount={currentBayCount}
          bayNames={currentBayNames}
          initialDate={selectedDate}
          editingBooking={workspaceEditingBooking}
          customers={customers}
          onCreate={async (booking) => {
            const saved = await handleCreateBooking(booking)
            // Started from the schedule → go back to it, on the booked day.
            if (saved && prefill?.slot) {
              setPrefill(null)
              showWorkshopDay(parseDateStr(booking.date))
            }
            return saved
          }}
          onUpdate={handleWorkspaceUpdate}
          onClose={() => {
            setPageMode('browse')
            setPrefill(null)
            setWorkspaceEditingBooking(null)
            setEditingBooking(null)
            setCarryOverBooking(null)
          }}
          // Block clicks open the read-only details modal — Edit there
          // switches the workspace into edit mode for that booking.
          onBookingEdit={setDetailsBooking}
          onBookingUpdate={canManageBookings ? handleBookingDragUpdate : undefined}
        />
      )}

      {/* ── WORKSHOP ───────────────────────────────────────────────────────── */}
      {browsing && viewMode === 'today' && (
        <div className="flex flex-col lg:flex-row gap-4">
          <div className="flex-1 min-w-0">
            <ServiceTodayView
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
              bookings={mergedBookings}
              view={workshopTabView}
              onViewChange={setWorkshopTabView}
              allowWeek={isWideScreen}
              bayNames={currentBayNames}
              {...cardActions}
              // 🏭 Bay × time grid for the selected date. Clicking a booking
              // opens its details, drag / resize reschedules it, and picking
              // empty cells offers a booking or a break.
              schedule={
                <div className="flex flex-col">
                  <WorkshopGridFilters
                    hideDateNav
                    selectedDate={selectedDate}
                    onDateChange={setSelectedDate}
                    bayCount={currentBayCount}
                    bayNames={currentBayNames}
                    bayFilter={workshopBayFilter}
                    onBayFilterChange={setWorkshopBayFilter}
                    mechanicFilter={workshopMechanicFilter}
                    onMechanicFilterChange={setWorkshopMechanicFilter}
                    partsFilter={workshopPartsFilter}
                    onPartsFilterChange={setWorkshopPartsFilter}
                  />
                  {/* 📡 External-provider bookings on the selected day. They
                      have no bay column, so they'd otherwise be invisible
                      here. Hidden when there are none. */}
                  <ExternalBookingsTicker
                    bookings={mergedBookings}
                    selectedDate={selectedDate}
                    onBookingClick={setDetailsBooking}
                  />
                  {workshopTabView === 'week' ? (
                    <WorkshopWeekGrid
                      selectedDate={selectedDate}
                      bookings={mergedBookings}
                      bayCount={currentBayCount}
                      bayNames={currentBayNames}
                      mechanicFilter={workshopMechanicFilter}
                      partsFilter={workshopPartsFilter}
                      onPickDate={setSelectedDate}
                      onOpenDay={(d) => {
                        setSelectedDate(d)
                        setWorkshopTabView('day')
                      }}
                      onBookingEdit={(b) => {
                        if (b.id.startsWith('garage-')) return
                        setWorkspaceEditingBooking(b)
                        setEditingBooking(b)
                        setPageMode('new-booking')
                      }}
                    />
                  ) : (
                    <div className="flex-1 overflow-auto">
                      <WorkshopScheduleGrid
                        selectedDate={selectedDate}
                        bookings={mergedBookings}
                        bayCount={currentBayCount}
                        bayNames={currentBayNames}
                        bayFilter={workshopBayFilter}
                        mechanicFilter={workshopMechanicFilter}
                        partsFilter={workshopPartsFilter}
                        // Keeps the picked slots highlighted behind the sheet.
                        formSelection={{
                          serviceBay: slotPick?.bay ?? null,
                          timeSlot: slotPick?.timeSlot ?? null,
                          slotCount: slotPick?.slotCount ?? 1,
                          isExternalProvider: false,
                        }}
                        // Single click = 30 min, drag = N×30 min.
                        onCellClick={(bay, timeSlot, slotCount) =>
                          setSlotPick({ bay, timeSlot, slotCount: slotCount ?? 1 })
                        }
                        // Block click → details modal (read-only summary;
                        // Edit jumps to workspace edit mode, Delete removes).
                        onBookingClick={setDetailsBooking}
                        onBookingUpdate={canManageBookings ? handleBookingDragUpdate : undefined}
                        customers={customers}
                      />
                    </div>
                  )}
                </div>
              }
            />
          </div>

          {/* Right: mini calendar + next bookings */}
          <aside className="w-full lg:w-[280px] flex-shrink-0 flex flex-col gap-4">
            <MiniCalendar
              selectedDate={selectedDate}
              bookings={mergedBookings}
              onDateSelect={showWorkshopDay}
              focusDate={miniCalendarFocusDate}
            />
            <div className={`${PANEL} p-4`}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[15px] font-bold text-[#012619] dark:text-white">{t('serviceBookings.content.upcomingPanelTitle')}</span>
                <button
                  type="button"
                  onClick={() => openUpcoming('all')}
                  className={`text-[13px] text-[#025940] dark:text-[#72A68E] font-semibold hover:underline rounded ${FOCUS}`}
                >
                  {t('serviceBookings.content.upcomingPanelAllLink')}
                </button>
              </div>
              {upcomingBookings.length === 0 ? (
                <p className="text-sm text-[#5b6f65] dark:text-gray-400 py-4">{t('serviceBookings.content.upcomingPanelEmpty')}</p>
              ) : (
                <div>
                  {upcomingBookings.map(b => (
                    <UpcomingItem
                      key={b.id}
                      booking={b}
                      onClick={() => handleEditBooking(b)}
                      bayNames={currentBayNames}
                    />
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ── UPCOMING ───────────────────────────────────────────────────────── */}
      {browsing && viewMode === 'upcoming' && (
        <div className="flex flex-col lg:flex-row gap-4">
          <div className="flex-1 min-w-0">
            <UpcomingView
              bookings={mergedBookings}
              bayNames={currentBayNames}
              filter={upcomingFilter}
              onFilterChange={setUpcomingFilter}
              {...cardActions}
            />
          </div>
          <aside className="w-full lg:w-[280px] flex-shrink-0">
            <MiniCalendar
              selectedDate={selectedDate}
              bookings={mergedBookings}
              onDateSelect={showWorkshopDay}
              focusDate={miniCalendarFocusDate}
            />
          </aside>
        </div>
      )}

      {/* ── CALENDAR ───────────────────────────────────────────────────────── */}
      {browsing && viewMode === 'calendar' && (
        <ServiceCalendar
          ref={calendarRef}
          bookings={mergedBookings}
          onDateSelect={handleDateSelect}
          onBookingEdit={handleEditBooking}
          onBookingDelete={handleDeleteBooking}
          onMarkCompleted={handleMarkCompleted}
          onCheckInToGarage={handleCheckInToGarage}
          isTimeSlotAvailable={isTimeSlotAvailable}
          getBookingsForDate={getBookingsForDate}
          searchReg={showSearch ? searchReg : ''}
          matchingDates={matchingDates}
          bayNames={currentBayNames}
        />
      )}

      {/* ── HISTORY ────────────────────────────────────────────────────────── */}
      {browsing && viewMode === 'history' && (
        <GarageHistoryView
          organizationId={organizationId}
          bookings={bookings}
          bayNames={currentBayNames}
          status={historyStatus}
          onStatusChange={setHistoryStatus}
          onOpenBooking={setDetailsBooking}
          onOpenDay={handleOpenDay}
          onPickReg={setSearchReg}
        />
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          BOOKING MODAL
          selectedDateForModal is pre-populated when clicking a day cell or + Book
      ══════════════════════════════════════════════════════════════════════ */}
      {showBookingModal && (
        <ServiceBookingModal
          isOpen={showBookingModal}
          onClose={handleCloseModal}
          selectedDate={selectedDateForModal}
          vehicles={vehicles}
          existingBooking={editingBooking}
          onSave={editingBooking ? handleUpdateBooking : handleCreateBooking}
          isTimeSlotAvailable={isTimeSlotAvailable}
          bayCount={currentBayCount}
          bayNames={currentBayNames}
        />
      )}

      {/* 📊 Working Report — admin-only modal. Shows mechanic-by-mechanic
          breakdown of jobs + slots covered for the chosen period. */}
      {isAdmin && (
        <WorkingReportModal
          isOpen={showWorkingReport}
          onClose={() => setShowWorkingReport(false)}
          bookings={mergedBookings}
        />
      )}

      {/* 👁️ Read-only booking details — opened by clicking a workshop block.
          From here the user picks Edit (→ workspace edit mode, slot
          cleared so they re-pick) or Delete (→ existing confirmation
          flow). Synthetic at-garage entries (id starts with "garage-")
          aren't editable / deletable through this path so we hide both
          buttons for them. */}
      {detailsBooking && (
        <BookingDetailsModal
          isOpen={!!detailsBooking}
          booking={detailsBooking}
          customers={customers}
          bayNames={currentBayNames}
          onCarryOver={detailsBooking.id.startsWith('garage-') ? undefined : handleCarryOver}
          onClose={() => setDetailsBooking(null)}
          onEdit={
            detailsBooking.id.startsWith('garage-')
              ? undefined
              : (b) => {
                  setDetailsBooking(null)
                  setWorkspaceEditingBooking(b)
                  // Also set editingBooking — handleUpdateBooking reads
                  // its id from this state. Cleared when the workspace
                  // closes (see onClose above).
                  setEditingBooking(b)
                  setPageMode('new-booking')
                }
          }
          onDelete={
            detailsBooking.id.startsWith('garage-')
              ? undefined
              : (id) => {
                  setDetailsBooking(null)
                  handleDeleteBooking(id)
                }
          }
          // Mark complete from any block click — same handler the today
          // view's per-row Complete button uses, including its garage-
          // vehicle "return from garage" branch.
          onComplete={handleMarkCompleted}
        />
      )}

      {/* Slots picked on the workshop schedule → booking or break */}
      {slotPick && (
        <SlotActionSheet
          pick={slotPick}
          date={selectedDate}
          bayNames={currentBayNames}
          maxSlots={freeSlotsFrom(slotPick)}
          onLengthChange={(slotCount) => setSlotPick({ ...slotPick, slotCount })}
          onBook={canManageBookings ? () => {
            setSlotPick(null)
            openNewBooking({ slot: slotPick })
          } : undefined}
          isPastDay={toDateStr(selectedDate) < toDateStr(new Date())}
          onBreak={() => {
            setSlotPick(null)
            handleAddLunchBreak(slotPick.bay, slotPick.timeSlot, slotPick.slotCount)
          }}
          onClose={() => setSlotPick(null)}
        />
      )}

      {/* 🛞 Internal-only mileage prompt — shown before completing a workshop
          job. Cancel/X aborts (nothing completes); the two action buttons
          each complete (with or without a reading). */}
      {mileagePromptBooking && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4 z-[60]"
          onClick={() => setMileagePromptBooking(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border-2 border-[#012619]/10 dark:border-gray-700 overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="bg-[#012619] px-5 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-white font-bold text-sm">{t('serviceBookings.content.mileagePromptTitle')}</p>
                <p className="text-[#72A68E] text-xs mt-0.5 truncate">{mileagePromptBooking.registration}</p>
              </div>
              <button
                type="button"
                onClick={() => setMileagePromptBooking(null)}
                className="p-1.5 rounded-lg text-[#72A68E] hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
                aria-label={t('serviceBookings.content.mileageCancel')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#4a5e54] dark:text-gray-300 uppercase tracking-wide mb-1.5">
                  {t('serviceBookings.content.mileagePromptLabel')}
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  autoFocus
                  value={mileageInput}
                  onChange={e => setMileageInput(e.target.value)}
                  placeholder={t('serviceBookings.content.mileagePromptPlaceholder')}
                  className="w-full px-3.5 py-3 text-sm border border-[#e2e8e5] dark:border-gray-600 rounded-xl bg-white dark:bg-gray-800 text-[#012619] dark:text-white focus:ring-2 focus:ring-[#025940]/30 focus:border-[#025940] shadow-sm"
                />
                <p className="text-[10px] text-[#8a9e94] mt-1.5">{t('serviceBookings.content.mileagePromptHint')}</p>
              </div>

              {/* 🧩 Final parts review — confirm/add the parts used on this job
                  before completing. Opens the same live parts modal. */}
              <button
                type="button"
                onClick={() => setShowCompletionParts(true)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-[#025940] dark:text-[#72A68E] border border-[#025940]/25 dark:border-[#72A68E]/30 hover:bg-[#025940]/8 dark:hover:bg-[#025940]/20 transition-colors"
              >
                <Package className="w-4 h-4" />
                {t('serviceBookings.content.reviewPartsBtn')}
              </button>

              <div className="flex flex-col gap-2 pt-1">
                <Button
                  onClick={() => {
                    const b = mileagePromptBooking
                    if (!b) return
                    const n = parseInt(mileageInput, 10)
                    setMileagePromptBooking(null)
                    finalizeMarkCompleted(b, Number.isFinite(n) && n >= 0 ? n : undefined)
                  }}
                  className="w-full bg-[#025940] hover:bg-[#012619] text-white font-bold py-2.5 text-sm border-0 shadow-none"
                >
                  {t('serviceBookings.content.mileageSaveComplete')}
                </Button>
                <Button
                  onClick={() => {
                    const b = mileagePromptBooking
                    if (!b) return
                    setMileagePromptBooking(null)
                    finalizeMarkCompleted(b)
                  }}
                  className="w-full bg-[#f0f4f2] dark:bg-gray-700 text-[#4a5e54] dark:text-gray-300 hover:bg-[#e2e8e5] dark:hover:bg-gray-600 font-semibold py-2.5 text-sm border border-[#c8d5ce] dark:border-gray-600 shadow-none"
                >
                  {t('serviceBookings.content.mileageSkipComplete')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🧩 Parts review launched from the completion prompt — layers above it
          (z-100 > z-60) and returns to the prompt on close. */}
      {mileagePromptBooking && (
        <JobPartsModal
          booking={mileagePromptBooking}
          isOpen={showCompletionParts}
          onClose={() => setShowCompletionParts(false)}
        />
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          PROFESSIONAL MODAL DIALOGS (all preserved from original)
      ══════════════════════════════════════════════════════════════════════ */}
      <ConfirmationModal
        isOpen={modalStates.showDeleteConfirm}
        onClose={() => setModalStates(prev => ({ ...prev, showDeleteConfirm: false, deleteBookingId: null }))}
        onConfirm={handleDeleteConfirm}
        title={t('serviceBookings.content.deleteModalTitle')}
        message={t('serviceBookings.content.deleteModalMessage')}
        confirmText={t('serviceBookings.content.deleteModalConfirm')}
        cancelText={t('serviceBookings.common.cancel')}
        variant="danger"
      />

      <AlertModal
        isOpen={modalStates.showTimeSlotAlert}
        onClose={closeTimeSlotAlert}
        title={t('serviceBookings.content.timeSlotConflictTitle')}
        message={modalStates.alertMessage}
        variant="error"
        actionText={t('serviceBookings.common.ok')}
      />

      <AlertModal
        isOpen={modalStates.showErrorAlert}
        onClose={closeError}
        title={t('serviceBookings.common.errorTitle')}
        message={modalStates.errorMessage}
        variant="error"
        actionText={t('serviceBookings.common.ok')}
      />

      <AlertModal
        isOpen={modalStates.showSuccessAlert}
        onClose={closeSuccess}
        title={t('serviceBookings.common.successTitle')}
        message={modalStates.successMessage}
        variant="success"
        actionText={t('serviceBookings.common.ok')}
      />

      {/* ✅ PRESERVED: Service Bay Confirmation Modal (exact same as original) */}
      <ConfirmationModal
        isOpen={modalStates.showServiceBayModal}
        onClose={() => {
          if (modalStates.serviceBayDecision?.onCancel) {
            modalStates.serviceBayDecision.onCancel()
          }
        }}
        onConfirm={() => {
          if (modalStates.serviceBayDecision) {
            modalStates.serviceBayDecision.onConfirm(modalStates.serviceBayDecision.availableBay)
          }
        }}
        title={t('serviceBookings.content.bayModalTitle')}
        message={
          modalStates.serviceBayDecision
            ? t('serviceBookings.content.bayModalMessage', {
                count: modalStates.serviceBayDecision.conflictingBookings.length,
                list: modalStates.serviceBayDecision.conflictingBookings.map(b =>
                  `• ${b.registration} - ${b.make} ${b.model}${b.serviceBay && b.serviceBay > 1 ? t('serviceBookings.content.bayModalListItemBay', { bay: b.serviceBay }) : ''}`
                ).join('\n'),
                bay: modalStates.serviceBayDecision.availableBay,
              })
            : ''
        }
        confirmText={t('serviceBookings.content.bayModalConfirm', { bay: modalStates.serviceBayDecision?.availableBay || 2 })}
        cancelText={t('serviceBookings.content.bayModalCancel')}
        variant="warning"
      />

      {/* ✅ PRESERVED: Service Completion Modal (exact same as original) */}
      <ConfirmationModal
        isOpen={modalStates.showServiceCompletionModal}
        onClose={() => {
          if (modalStates.completionCallback?.onCancel) {
            modalStates.completionCallback.onCancel()
          }
          setModalStates(prev => ({
            ...prev,
            showServiceCompletionModal: false,
            completionBooking: null,
            completionCallback: null
          }))
        }}
        onConfirm={() => {
          if (modalStates.completionCallback?.onConfirm) {
            modalStates.completionCallback.onConfirm()
          }
          setModalStates(prev => ({
            ...prev,
            showServiceCompletionModal: false,
            completionBooking: null,
            completionCallback: null
          }))
        }}
        title={t('serviceBookings.content.completionModalTitle')}
        message={
          modalStates.completionBooking
            ? t('serviceBookings.content.completionModalMessage', {
                registration: modalStates.completionBooking.registration,
                branchName: modalStates.completionBooking.originalBranchName || t('serviceBookings.content.completionModalFallbackBranch'),
              })
            : t('serviceBookings.content.completionModalMessageFallback')
        }
        confirmText={t('serviceBookings.content.completionModalConfirm')}
        cancelText={t('serviceBookings.content.completionModalCancel')}
        variant="default"
      />
    </div>
  )
}

export default ServiceBookingsContent