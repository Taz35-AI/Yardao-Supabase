// src/components/bodyshop/ui.tsx
// Shared look of the Bodyshop: text and input styles, stage colours in use,
// the stage bar and the mechanic badge. Plates and buttons come from the Garage
// tab so the two workshop pages stay one family.
'use client'

import React from 'react'
import { Camera } from 'lucide-react'
import { useT } from '@/lib/i18n'
import type { BodyshopJob, BodyshopStage } from '@/types/bodyshop'
import { BODYSHOP_STAGES, stageConfigFor } from '@/types/bodyshop'
import { FOCUS } from '@/components/features/service-bookings/garage/shared'

export { Plate, FOCUS, BTN_PRIMARY, BTN_QUIET } from '@/components/features/service-bookings/garage/shared'

export const INK = 'text-[#012619] dark:text-white'
export const MUTED = 'text-[#5b6f65] dark:text-gray-400'
export const LINE = 'border-[#dfe7e3] dark:border-gray-700'

export const INPUT =
  'rounded-lg border border-[#c8d5ce] dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-[15px] ' +
  'text-[#012619] dark:text-white placeholder:text-[#74877d] dark:placeholder:text-gray-500 ' +
  'focus:outline-none focus:ring-2 focus:ring-[#025940]/40 dark:focus:ring-[#72A68E]/50 disabled:opacity-60'

export const LABEL = 'block mb-1.5 text-[13px] font-medium text-[#5b6f65] dark:text-gray-400'

/** Small icon-only button (edit, delete, close). */
export const ICON_BTN =
  `inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[#5b6f65] dark:text-gray-400 ` +
  `hover:bg-[#eef3f0] dark:hover:bg-gray-700 hover:text-[#012619] dark:hover:text-white transition-colors disabled:opacity-40 ${FOCUS}`

export const ICON_BTN_DANGER =
  `inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[#5b6f65] dark:text-gray-400 ` +
  `hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-40 ${FOCUS}`

export function formatHours(h: number) {
  if (!h) return '0h'
  const hrs = Math.floor(h)
  const mins = Math.round((h - hrs) * 60)
  if (hrs === 0) return `${mins}m`
  if (mins === 0) return `${hrs}h`
  return `${hrs}h ${mins}m`
}

export function initials(name: string) {
  return name.split(/[\s@.]+/).filter(Boolean).map(n => n[0]).join('').toUpperCase().slice(0, 2)
}

export function vehicleName(job: Pick<BodyshopJob, 'vehicleMake' | 'vehicleModel'>) {
  return [job.vehicleMake, job.vehicleModel].filter(Boolean).join(' ')
}

/** Puts a stage's colour in --stage, for the classes below to mix from. */
export function stageVar(stage: string | undefined | null) {
  return { '--stage': stageConfigFor(stage).color } as React.CSSProperties
}

/** A stage's colour as a light tint with readable text, in both themes. */
export const STAGE_TINT =
  'bg-[color-mix(in_srgb,var(--stage)_13%,white)] text-[var(--stage)] ' +
  'dark:bg-[color-mix(in_srgb,var(--stage)_38%,#111827)] dark:text-[color-mix(in_srgb,var(--stage)_30%,white)]'

export function StageChip({ stage, hours }: { stage: string; hours?: number }) {
  const t = useT()
  return (
    <span style={stageVar(stage)} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${STAGE_TINT}`}>
      {t(`bodyshop.stage.${stage}`)}
      {hours !== undefined && <span className="tabular-nums">{formatHours(hours)}</span>}
    </span>
  )
}

export function Avatar({ name, className = 'h-6 w-6 text-[10px]' }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={`inline-flex flex-shrink-0 items-center justify-center rounded-full bg-[#012619] font-semibold text-white dark:bg-[#72A68E] dark:text-[#012619] ${className}`}>
      {initials(name)}
    </span>
  )
}

/** How many photos a job has, for the board cards. */
export function PhotoCount({ job }: { job: BodyshopJob }) {
  const t = useT()
  const count = job.photos?.length ?? 0
  if (count === 0) return null
  return (
    <span className={`mt-2 flex items-center gap-1.5 text-[13px] ${MUTED}`}>
      <Camera className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
      {t(count === 1 ? 'bodyshop.photos.countOne' : 'bodyshop.photos.countMany', { count })}
    </span>
  )
}

// ─── Stage bar ───────────────────────────────────────────────────────────────
// One segment per working stage. Solid: worked on or already passed. Pale: the
// job is here but has no hours yet. Grey: still to come.

const WORK_STAGES: BodyshopStage[] = BODYSHOP_STAGES.filter(s => s !== 'queued')

function segment(job: BodyshopJob, stage: BodyshopStage): 'done' | 'now' | 'todo' {
  if ((job.stageHours?.[stage] || 0) > 0) return 'done'
  if (job.stage === stage) return 'now'
  return BODYSHOP_STAGES.indexOf(stage) < BODYSHOP_STAGES.indexOf(job.stage) ? 'done' : 'todo'
}

const SEGMENT = {
  done: 'bg-[var(--stage)] dark:bg-[color-mix(in_srgb,var(--stage)_70%,white)]',
  now: 'bg-[color-mix(in_srgb,var(--stage)_40%,white)] dark:bg-[color-mix(in_srgb,var(--stage)_60%,#111827)]',
  todo: 'bg-[#e3eae6] dark:bg-gray-700',
}

export function StageBar({ job }: { job: BodyshopJob }) {
  const t = useT()
  const text = (s: BodyshopStage) => `${t(`bodyshop.stage.${s}`)} ${formatHours(job.stageHours?.[s] || 0)}`
  return (
    <div role="img" aria-label={WORK_STAGES.map(text).join(', ')} className="flex gap-1">
      {WORK_STAGES.map(s => (
        <span key={s} title={text(s)} style={stageVar(s)} className={`h-1.5 flex-1 rounded-sm ${SEGMENT[segment(job, s)]}`} />
      ))}
    </div>
  )
}

/** The stage bar with names and hours, for the dark header of the job panel. */
export function StageBarDetailed({ job }: { job: BodyshopJob }) {
  const t = useT()
  return (
    <ol className="grid grid-cols-4 gap-1.5">
      {WORK_STAGES.map(s => {
        const state = segment(job, s)
        const hours = job.stageHours?.[s] || 0
        const here = job.stage === s && job.status === 'open'
        return (
          <li key={s} style={stageVar(s)} aria-current={here ? 'step' : undefined} className="min-w-0">
            <span className={`block h-1.5 rounded-sm ${
              state === 'done' ? 'bg-[color-mix(in_srgb,var(--stage)_65%,white)]'
                : state === 'now' ? 'bg-[color-mix(in_srgb,var(--stage)_65%,white)] opacity-50' : 'bg-white/15'
            }`} />
            <span className={`mt-1.5 block truncate text-[13px] ${here ? 'font-semibold text-white' : 'text-[#a9c4b8]'}`}>
              {t(`bodyshop.stage.${s}`)}
            </span>
            <span className={`block text-sm font-semibold tabular-nums ${hours > 0 ? 'text-white' : 'text-white/40'}`}>
              {hours > 0 ? formatHours(hours) : '–'}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
