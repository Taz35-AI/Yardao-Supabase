// src/components/bodyshop/StageMoveDialog.tsx
// Opens when a job moves forward a stage, or is marked complete. Asks for the
// hours on the stage being finished and who did them, then who takes the next
// stage. When completing, shows everyone who worked on the vehicle instead.
'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronDown, X } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { useMechanics } from '@/hooks/useMechanics'
import type { BodyshopJob, BodyshopStage, DailyLog } from '@/types/bodyshop'
import { BODYSHOP_STAGES, stageConfigFor, workedBy } from '@/types/bodyshop'

export type Person = { id: string; name: string }

export interface StageMoveResult {
  /** Hours to add to the stage being left; omitted when none were typed. */
  hours?: { hours: number; mechanic: Person | null }
  /** Who takes the next stage; undefined = leave the assignment as it is. */
  nextMechanic?: Person | null
}

export function formatHours(h: number) {
  if (!h) return '0h'
  const hrs = Math.floor(h)
  const mins = Math.round((h - hrs) * 60)
  if (hrs === 0) return `${mins}m`
  if (mins === 0) return `${hrs}h`
  return `${hrs}h ${mins}m`
}

function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ─── Who worked on the vehicle ───────────────────────────────────────────────
// One row per person: their hours in each stage and their total.

export function WorkSummary({ logs, tone = 'light' }: { logs: DailyLog[]; tone?: 'light' | 'dark' }) {
  const t = useT()
  const people = useMemo(() => {
    const map = new Map<string, { name: string; total: number; stages: Map<string, number> }>()
    for (const log of logs) {
      const who = workedBy(log)
      const row = map.get(who.key) ?? { name: who.name, total: 0, stages: new Map() }
      row.total += log.hours || 0
      row.stages.set(log.stage, (row.stages.get(log.stage) || 0) + (log.hours || 0))
      map.set(who.key, row)
    }
    return [...map.values()].sort((a, b) => b.total - a.total)
  }, [logs])

  const dark = tone === 'dark'
  if (people.length === 0) {
    return <p className={`text-sm ${dark ? 'text-[#72A68E]/70' : 'text-[#5b6f65]'}`}>{t('bodyshop.move.nobodyYet')}</p>
  }
  const total = people.reduce((s, p) => s + p.total, 0)
  return (
    <div className={`rounded-lg border divide-y ${dark ? 'border-[#025940] divide-[#025940]' : 'border-[#e2e8e5] divide-[#e8eeeb]'}`}>
      {people.map(p => (
        <div key={p.name} className="flex items-start justify-between gap-3 px-3 py-2.5">
          <div className="min-w-0">
            <p className={`text-sm font-semibold truncate ${dark ? 'text-white' : 'text-[#012619]'}`}>{p.name}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {[...p.stages.entries()].map(([stage, hrs]) => {
                const cfg = stageConfigFor(stage)
                return (
                  <span key={stage} className="text-[11px] font-semibold px-1.5 py-0.5 rounded"
                    style={{ backgroundColor: cfg.bgColor, color: cfg.color }}>
                    {t(`bodyshop.stage.${stage}`)} {formatHours(hrs)}
                  </span>
                )
              })}
            </div>
          </div>
          <span className={`flex-shrink-0 text-sm font-bold tabular-nums ${dark ? 'text-white' : 'text-[#012619]'}`}>{formatHours(p.total)}</span>
        </div>
      ))}
      {people.length > 1 && (
        <div className="flex items-center justify-between px-3 py-2">
          <span className={`text-[13px] font-medium ${dark ? 'text-[#72A68E]' : 'text-[#5b6f65]'}`}>{t('bodyshop.move.total')}</span>
          <span className={`text-sm font-bold tabular-nums ${dark ? 'text-white' : 'text-[#012619]'}`}>{formatHours(total)}</span>
        </div>
      )}
    </div>
  )
}

// ─── Mechanic select ─────────────────────────────────────────────────────────

export function MechanicSelect({
  id, value, onChange, keep, placeholder, className = '', tone = 'light',
}: {
  tone?: 'light' | 'dark'
  id?: string
  value: string
  onChange: (id: string) => void
  /** A person to keep in the list even if they're no longer an active mechanic. */
  keep?: Person | null
  placeholder: string
  className?: string
}) {
  const t = useT()
  const { mechanics } = useMechanics()
  const orphan = keep?.id && !mechanics.some(m => m.uid === keep.id) ? keep : null
  return (
    <div className={`relative ${className}`}>
      <select id={id} value={value} onChange={e => onChange(e.target.value)}
        className={tone === 'dark'
          ? 'w-full appearance-none bg-[#025940]/30 border border-[#025940] rounded-xl pl-4 pr-10 py-3 text-base text-white focus:outline-none focus:border-[#72A68E] [&>option]:text-[#012619]'
          : 'h-11 sm:h-10 w-full appearance-none rounded-lg border border-[#c8d5ce] bg-white pl-3 pr-9 text-base sm:text-[15px] text-[#012619] focus:outline-none focus:ring-2 focus:ring-[#025940]/40'}>
        <option value="">{placeholder}</option>
        {orphan && <option value={orphan.id}>{t('bodyshop.job.noLongerActive', { name: orphan.name })}</option>}
        {mechanics.map(m => <option key={m.uid} value={m.uid}>{m.displayName || m.email}</option>)}
      </select>
      <ChevronDown className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 ${tone === 'dark' ? 'text-[#72A68E]' : 'text-[#5b6f65]'}`} aria-hidden />
    </div>
  )
}

export function usePersonLookup() {
  const { mechanics } = useMechanics()
  return (id: string, fallback?: Person | null): Person | null => {
    if (!id) return null
    if (fallback?.id === id) return fallback
    const m = mechanics.find(x => x.uid === id)
    return { id, name: m?.displayName || m?.email || 'Unknown' }
  }
}

// ─── Dialog ──────────────────────────────────────────────────────────────────

interface StageMoveDialogProps {
  job: BodyshopJob
  /** The stage the job moves to, or 'complete'. */
  target: BodyshopStage | 'complete'
  loadLogs: (jobId: string) => Promise<DailyLog[]>
  onConfirm: (result: StageMoveResult) => Promise<void>
  onClose: () => void
}

export function StageMoveDialog({ job, target, loadLogs, onConfirm, onClose }: StageMoveDialogProps) {
  const t = useT()
  const { mechanics } = useMechanics()
  const lookup = usePersonLookup()
  const dialogRef = useRef<HTMLDivElement>(null)

  const [logs, setLogs] = useState<DailyLog[] | null>(null)
  const assigned: Person | null = job.assignedMechanicId
    ? { id: job.assignedMechanicId, name: job.assignedMechanicName || t('bodyshop.job.formerMechanic') }
    : null
  const [hours, setHours] = useState('')
  const [workerId, setWorkerId] = useState(assigned?.id ?? '')
  const [nextChoice, setNextChoice] = useState<'same' | 'other'>(assigned ? 'same' : 'other')
  const [nextId, setNextId] = useState('')
  const [saving, setSaving] = useState(false)

  const fromStage = job.stage
  const completing = target === 'complete'
  const asksHours = fromStage !== 'queued'
  const movingForward = !completing && BODYSHOP_STAGES.indexOf(target) > BODYSHOP_STAGES.indexOf(fromStage)
  // Nobody works a job while it waits in the queue.
  const asksNext = !completing && target !== 'queued'
  const hasMechanics = mechanics.length > 0 || !!assigned

  useEffect(() => {
    let live = true
    if (job.id) loadLogs(job.id).then(l => { if (live) setLogs(l) })
    return () => { live = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id])

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.focus({ preventScroll: true })
    return () => previous?.focus?.({ preventScroll: true })
  }, [])

  const stageLogs = (logs ?? []).filter(l => l.stage === fromStage)
  const loggedHours = stageLogs.reduce((s, l) => s + (l.hours || 0), 0)
  const hoursNum = parseFloat(hours)
  const typedHours = hours.trim() !== '' && !isNaN(hoursNum) && hoursNum > 0 && hoursNum <= 24
  const badHours = hours.trim() !== '' && !typedHours
  // Moving on needs hours on the stage being left. Moving back or completing
  // only offers the box, as a job can go back before anyone worked on it.
  const needsHours = asksHours && movingForward && loggedHours === 0
  const canConfirm = logs !== null && !saving && !badHours && (!needsHours || typedHours)
    && (!typedHours || !hasMechanics || !!workerId)

  // The completion summary includes the hours being added now.
  const worker = lookup(workerId, assigned)
  const previewLogs: DailyLog[] = useMemo(() => {
    if (!typedHours) return logs ?? []
    return [...(logs ?? []), {
      date: todayISO(), hours: hoursNum, materials: [], stage: fromStage,
      loggedBy: '', loggedByName: '', createdAt: '',
      mechanicId: worker?.id ?? null, mechanicName: worker?.name ?? null,
    }]
  }, [logs, typedHours, hoursNum, fromStage, worker?.id, worker?.name])

  const submit = async () => {
    if (!canConfirm) return
    setSaving(true)
    const result: StageMoveResult = {}
    if (typedHours) result.hours = { hours: hoursNum, mechanic: worker }
    if (asksNext && hasMechanics) {
      const next = nextChoice === 'same' && assigned ? assigned : lookup(nextId, assigned)
      if ((next?.id ?? null) !== (assigned?.id ?? null)) result.nextMechanic = next
    }
    try { await onConfirm(result) } finally { setSaving(false) }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose() }
  }

  const fromLabel = t(`bodyshop.stage.${fromStage}`)
  const toLabel = completing ? t('bodyshop.move.complete') : t(`bodyshop.stage.${target}`)
  const label = 'block mb-1.5 text-[13px] font-medium text-[#5b6f65]'
  const section = 'px-5 py-4 border-t border-[#e8eeeb]'
  const radio = (on: boolean) =>
    `flex items-center gap-3 min-h-[44px] px-3 rounded-lg border cursor-pointer transition-colors ${
      on ? 'border-[#025940] bg-[#025940]/[0.06]' : 'border-[#c8d5ce] hover:bg-[#f3f7f5]'
    }`

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-black/50" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="stage-move-title"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        onClick={e => e.stopPropagation()}
        className="w-full sm:w-[440px] max-h-[92vh] flex flex-col overflow-hidden bg-white rounded-t-2xl sm:rounded-xl border border-[#dfe7e3] shadow-[0_16px_40px_-8px_rgba(1,38,25,0.35)] outline-none"
      >
        <div className="flex items-start justify-between gap-3 pl-5 pr-3 pt-4 pb-3.5">
          <div className="min-w-0">
            <h2 id="stage-move-title" className="text-base font-semibold text-[#012619]">
              {completing ? t('bodyshop.move.titleComplete') : t('bodyshop.move.title', { stage: toLabel })}
            </h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-[#5b6f65]">
              <span className="font-mono font-bold tracking-wider text-[#012619]">{job.vehicleRegistration}</span>
              <span aria-hidden>·</span>
              {fromLabel} <ArrowRight className="w-3.5 h-3.5" aria-hidden /> {toLabel}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('bodyshop.common.cancel')}
            className="h-9 w-9 flex-shrink-0 inline-flex items-center justify-center rounded-lg text-[#5b6f65] hover:bg-[#eef3f0]">
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="overflow-y-auto">
          {asksHours && (
            <div className={section}>
              <p className="text-sm font-semibold text-[#012619]">{t('bodyshop.move.hoursOn', { stage: fromLabel })}</p>
              {logs === null ? (
                <p className="mt-2 text-sm text-[#5b6f65]">{t('bodyshop.move.loading')}</p>
              ) : stageLogs.length > 0 ? (
                <p className="mt-1 text-[13px] text-[#5b6f65]">
                  {t('bodyshop.move.alreadyLogged', { hours: formatHours(loggedHours) })}{' '}
                  {[...new Set(stageLogs.map(l => workedBy(l).name))].join(', ')}
                </p>
              ) : (
                <p className="mt-1 text-[13px] text-[#5b6f65]">{t('bodyshop.move.noneLogged')}</p>
              )}
              <div className={`mt-3 grid gap-3 ${hasMechanics ? 'grid-cols-[1fr_7rem]' : 'grid-cols-1'}`}>
                {hasMechanics && (
                  <div>
                    <label htmlFor="move-worker" className={label}>{t('bodyshop.move.workedBy')}</label>
                    <MechanicSelect id="move-worker" value={workerId} onChange={setWorkerId} keep={assigned}
                      placeholder={t('bodyshop.move.chooseMechanic')} />
                  </div>
                )}
                <div>
                  <label htmlFor="move-hours" className={label}>
                    {needsHours ? t('bodyshop.move.hours') : t('bodyshop.move.addHours')}
                  </label>
                  <input id="move-hours" type="number" inputMode="decimal" step="0.25" min="0.25" max="24"
                    value={hours} onChange={e => setHours(e.target.value)} placeholder="0"
                    className={`h-11 sm:h-10 w-full rounded-lg border px-3 text-base sm:text-[15px] tabular-nums text-[#012619] focus:outline-none focus:ring-2 focus:ring-[#025940]/40 ${badHours ? 'border-red-400' : 'border-[#c8d5ce]'}`} />
                </div>
              </div>
              {needsHours && !typedHours && logs !== null && (
                <p className="mt-2 text-[13px] text-[#9a5b00]">{t('bodyshop.move.hoursRequired', { stage: fromLabel })}</p>
              )}
              {typedHours && hasMechanics && !workerId && (
                <p className="mt-2 text-[13px] text-[#9a5b00]">{t('bodyshop.move.pickWorker')}</p>
              )}
            </div>
          )}

          {asksNext && hasMechanics && (
            <div className={section}>
              <p className="text-sm font-semibold text-[#012619] mb-3">{t('bodyshop.move.whoNext', { stage: toLabel })}</p>
              {assigned ? (
                <div className="space-y-2">
                  <label className={radio(nextChoice === 'same')}>
                    <input type="radio" name="next-mechanic" className="accent-[#025940] w-4 h-4"
                      checked={nextChoice === 'same'} onChange={() => setNextChoice('same')} />
                    <span className="text-[15px] text-[#012619]">
                      {t('bodyshop.move.sameMechanic')} <span className="font-semibold">({assigned.name})</span>
                    </span>
                  </label>
                  <label className={radio(nextChoice === 'other')}>
                    <input type="radio" name="next-mechanic" className="accent-[#025940] w-4 h-4"
                      checked={nextChoice === 'other'} onChange={() => setNextChoice('other')} />
                    <span className="text-[15px] text-[#012619]">{t('bodyshop.move.differentMechanic')}</span>
                  </label>
                  {nextChoice === 'other' && (
                    <MechanicSelect value={nextId} onChange={setNextId} placeholder={t('bodyshop.job.unassigned')} className="pt-1" />
                  )}
                </div>
              ) : (
                <MechanicSelect value={nextId} onChange={setNextId} placeholder={t('bodyshop.job.unassigned')} />
              )}
            </div>
          )}

          {completing && (
            <div className={section}>
              <p className="text-sm font-semibold text-[#012619] mb-3">{t('bodyshop.move.whoWorked')}</p>
              {logs === null
                ? <p className="text-sm text-[#5b6f65]">{t('bodyshop.move.loading')}</p>
                : <WorkSummary logs={previewLogs} />}
            </div>
          )}
        </div>

        <div className="flex gap-2.5 px-5 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-[#e8eeeb] bg-[#f8faf9]">
          <button type="button" onClick={onClose}
            className="h-11 sm:h-10 flex-1 rounded-lg border border-[#c8d5ce] bg-white text-sm font-semibold text-[#012619] hover:bg-[#f3f7f5]">
            {t('bodyshop.common.cancel')}
          </button>
          <button type="button" onClick={submit} disabled={!canConfirm}
            className="h-11 sm:h-10 flex-[1.4] rounded-lg bg-[#025940] hover:bg-[#03704f] text-sm font-semibold text-white disabled:opacity-40">
            {saving ? t('bodyshop.common.saving') : completing ? t('bodyshop.move.confirmComplete') : t('bodyshop.move.confirm', { stage: toLabel })}
          </button>
        </div>
      </div>
    </div>
  )
}
