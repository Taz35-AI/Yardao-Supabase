// src/components/features/service-bookings/garage/shared.tsx
// Small building blocks shared by the Garage tab's search, history and
// upcoming views.
'use client'

import React from 'react'
import { useT } from '@/lib/i18n'
import type { HistoryJob } from '@/utils/serviceBookings/jobHistory'

export const PANEL =
  'bg-white dark:bg-gray-800 rounded-2xl border border-[#dfe7e3] dark:border-gray-700'

export const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#025940]/50 dark:focus-visible:ring-[#72A68E]/60'

export const SELECT =
  `h-10 px-3 text-sm rounded-xl border border-[#dfe7e3] dark:border-gray-600 bg-white dark:bg-gray-800 text-[#012619] dark:text-white ${FOCUS}`

export const BTN_PRIMARY =
  `h-10 px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-[#025940] hover:bg-[#012619] text-white text-sm font-semibold transition-colors ${FOCUS}`

export const BTN_QUIET =
  `h-10 px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-[#c8d5ce] dark:border-gray-600 text-sm font-semibold text-[#025940] dark:text-[#72A68E] hover:bg-[#f3f7f5] dark:hover:bg-gray-700 transition-colors ${FOCUS}`

export const ROW_LIST =
  'divide-y divide-[#e8eeeb] dark:divide-gray-700 border-t border-[#e8eeeb] dark:border-gray-700'

export const pill = (active: boolean) =>
  `h-8 px-3 rounded-lg text-[13px] font-medium transition-colors ${FOCUS} ${
    active
      ? 'bg-[#012619] text-white dark:bg-[#72A68E] dark:text-[#012619]'
      : 'bg-[#eef3f0] text-[#4a5e54] hover:bg-[#dfe9e4] dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
  }`

/** Translator scoped to the Garage tab's own strings. */
export function useGarageT() {
  const t = useT()
  return (key: string, vars?: Record<string, string | number>) =>
    t(`serviceBookings.garage.${key}`, vars)
}

export function useJobCount() {
  const g = useGarageT()
  return (count: number) => (count === 1 ? g('jobOne') : g('jobMany', { count }))
}

export function Plate({ reg, size = 'md' }: { reg: string; size?: 'sm' | 'md' | 'lg' }) {
  const sizes = {
    sm: 'text-xs px-1.5 py-0.5 rounded',
    md: 'text-sm px-2 py-0.5 rounded-[5px]',
    lg: 'text-xl sm:text-2xl px-3 py-1 rounded-md',
  }
  return (
    <span className={`inline-block whitespace-nowrap bg-[#f6d33c] text-[#1a1a1a] font-mono font-bold tracking-[0.06em] ring-1 ring-black/15 ${sizes[size]}`}>
      {reg || '—'}
    </span>
  )
}

const TONES = {
  green: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-300',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-300',
  // Hex on purpose: the app theme turns Tailwind's blues and purples green,
  // which would make "Scheduled" look the same as "Invoiced".
  blue: 'bg-[#dfe9f7] text-[#1f4170] dark:bg-[#1f3a5f] dark:text-[#b9d2f2]',
  purple: 'bg-[#ece4f7] text-[#4b2a7b] dark:bg-[#3c2a5c] dark:text-[#d3c1ee]',
  red: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  grey: 'bg-[#eef3f0] text-[#4a5e54] dark:bg-gray-700 dark:text-gray-300',
}

export function Chip({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold px-2 py-0.5 rounded-md ${TONES[tone]}`}>
      {children}
    </span>
  )
}

/** One label per job: the invoice state once it's done, otherwise its status. */
export function JobStateChip({ job }: { job: Pick<HistoryJob, 'status' | 'invoice'> }) {
  const t = useT()
  if (job.status === 'completed') {
    if (job.invoice === 'invoiced') return <Chip tone="green">{t('serviceBookings.invoice.invoiced')}</Chip>
    if (job.invoice === 'notInvoiced') return <Chip tone="amber">{t('serviceBookings.invoice.notInvoiced')}</Chip>
    return <Chip tone="grey">{t('serviceBookings.status.completed')}</Chip>
  }
  if (job.status === 'cancelled') return <Chip tone="red">{t('serviceBookings.status.cancelled')}</Chip>
  if (job.status === 'checked_in_to_garage') return <Chip tone="purple">{t('serviceBookings.status.atGarage')}</Chip>
  if (job.status === 'in-progress') return <Chip tone="amber">{t('serviceBookings.status.inProgress')}</Chip>
  return <Chip tone="blue">{t('serviceBookings.status.scheduled')}</Chip>
}

export function EmptyState({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="text-base font-semibold text-[#012619] dark:text-white">{title}</p>
      {hint && <p className="mt-1 text-sm text-[#5b6f65] dark:text-gray-400">{hint}</p>}
      {children && <div className="mt-4 flex justify-center">{children}</div>}
    </div>
  )
}
