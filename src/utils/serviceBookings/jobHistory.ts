// src/utils/serviceBookings/jobHistory.ts
// One display shape for everything that counts as a "job" in the garage
// history: real bookings and hand-entered service records.
import type { ServiceBooking } from '@/types/serviceBookings'
import type { ManualServiceHistoryDoc } from '@/types/vehicleServiceHistory'
import { isNotInvoiced } from './exportNotInvoiced'

export const LUNCH_REG = 'LUNCH'

export type JobType = 'service' | 'mot' | 'brakes' | 'tyres' | 'other'
export const JOB_TYPES: JobType[] = ['service', 'mot', 'brakes', 'tyres', 'other']

export type InvoiceState = 'invoiced' | 'notInvoiced' | 'notNeeded' | null

export interface HistoryJob {
  key: string
  date: string // YYYY-MM-DD, the day the job was booked for
  registration: string
  make: string
  model: string
  works: string[]
  types: JobType[]
  isExternal: boolean
  garageName: string
  serviceBay?: number
  mechanic: string
  customer: string
  mileage?: number
  notes: string
  status: ServiceBooking['status']
  invoice: InvoiceState
  /** The booking behind this row; null for hand-entered records. */
  booking: ServiceBooking | null
}

// Whole words only: "mot" must not match "Starter Motor".
const TYPE_PATTERNS: Array<[JobType, RegExp]> = [
  ['service', /\bservices?\b|\boil\b/i],
  ['mot', /\bmot\b/i],
  ['brakes', /\bbrakes?\b/i],
  ['tyres', /\btyres?\b|\bpunctures?\b|\bwheel alignment\b|\btracking\b/i],
]

export const workList = (work: string | string[] | null | undefined): string[] =>
  (Array.isArray(work) ? work : [work]).map(w => (w || '').trim()).filter(Boolean)

export const isMotJob = (work: string | string[] | null | undefined): boolean =>
  workList(work).some(w => /\bmot\b/i.test(w))

export function jobTypesOf(works: string[]): JobType[] {
  const text = works.join(' | ')
  const found = TYPE_PATTERNS.filter(([, re]) => re.test(text)).map(([type]) => type)
  return found.length ? found : ['other']
}

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function parseDateStr(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

const validMileage = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined

export function jobFromBooking(b: ServiceBooking): HistoryJob {
  const works = workList(b.workRequired)
  const invoice: InvoiceState =
    b.status !== 'completed' ? null
    : b.invoiceId ? 'invoiced'
    : isNotInvoiced(b) ? 'notInvoiced'
    : 'notNeeded'
  return {
    key: `booking-${b.id}`,
    date: b.date,
    registration: b.registration,
    make: b.make || '',
    model: b.model || '',
    works,
    types: jobTypesOf(works),
    isExternal: !!b.isExternalProvider,
    garageName: b.externalProvider?.garageName || '',
    serviceBay: b.serviceBay,
    mechanic: b.assignedMechanicName || '',
    customer: b.customerName || '',
    mileage: validMileage(b.mileage),
    notes: (b.notes || '').trim(),
    status: b.status,
    invoice,
    booking: b,
  }
}

export function jobFromManual(m: ManualServiceHistoryDoc): HistoryJob {
  const works = workList(m.workDone)
  return {
    key: `manual-${m.id}`,
    date: (m.date || '').slice(0, 10),
    registration: m.registration,
    make: m.make || '',
    model: m.model || '',
    works,
    types: jobTypesOf(works),
    isExternal: m.locationType === 'external',
    garageName: m.garageName || '',
    mechanic: m.mechanicName || '',
    customer: '',
    mileage: validMileage(m.mileage),
    notes: (m.notes || '').trim(),
    status: 'completed',
    invoice: null,
    booking: null,
  }
}

export const isClosed = (status: ServiceBooking['status']): boolean =>
  status === 'completed' || status === 'cancelled'

export const isGarageEntry = (b: ServiceBooking): boolean =>
  b.status === 'checked_in_to_garage' || b.id.startsWith('garage-')

/** Bookings that are real, unfinished work. Leaves out lunch breaks and the
 *  read-only markers a carried-over job leaves behind. */
export const isOpenJob = (b: ServiceBooking): boolean =>
  !isClosed(b.status) && !b.carriedForward && b.registration !== LUNCH_REG

/** Unfinished work whose day has already gone by. */
export const isOverdueJob = (b: ServiceBooking, todayStr: string): boolean =>
  isOpenJob(b) && !isGarageEntry(b) && b.date < todayStr

export const newestFirst = (a: HistoryJob, b: HistoryJob): number =>
  b.date.localeCompare(a.date) ||
  (b.booking?.timeSlot || '').localeCompare(a.booking?.timeSlot || '')
