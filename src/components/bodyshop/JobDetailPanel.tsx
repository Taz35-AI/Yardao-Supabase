// src/components/bodyshop/JobDetailPanel.tsx
// 🔧 NEW: DamageEstimatesPanel — shows damage lines added at intake.
//         In 'prep' stage: tech enters estimated hours per damage line.
//         In all other stages: read-only display with estimates shown.

'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  X,
  Plus,
  CheckCircle2,
  RotateCcw,
  Trash2,
  PenLine,
  Package,
  Search,
} from 'lucide-react'
import { stockService } from '@/lib/services/stockService'
import { useAuth } from '@/contexts/AuthContext'
import { userProfileService } from '@/lib/firestore'
import { isAdminRole } from '@/lib/permissions'
import { useMechanics } from '@/hooks/useMechanics'
import { useT } from '@/lib/i18n'
import type { BodyshopJob, DailyLog, MaterialLine, DamageItem, JobPhoto } from '@/types/bodyshop'
import type { StockPart } from '@/types/stock'
import { MAX_JOB_PHOTOS, workedBy } from '@/types/bodyshop'
import type { DiagramChange } from '@/services/vehicleDiagramService'
import { JobPhotos } from './JobPhotos'
import { VehicleDiagram } from './VehicleDiagram'
import { MechanicSelect, WorkSummary, usePersonLookup, type Person } from './StageMoveDialog'
import {
  Avatar, BTN_PRIMARY, BTN_QUIET, FOCUS, ICON_BTN, ICON_BTN_DANGER, INK, INPUT, LABEL, LINE, MUTED,
  Plate, StageBarDetailed, StageChip, formatHours, vehicleName,
} from './ui'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

function formatDateTime(iso: string) {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** A part of the job with its heading; `aside` sits at the end of that line. */
function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={`border-t px-5 py-5 first:border-t-0 ${LINE}`}>
      <div className="mb-3 flex min-h-6 items-center justify-between gap-3">
        <h3 className={`text-[15px] font-semibold ${INK}`}>{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  )
}

const ADD_BTN =
  `inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg border border-[#c8d5ce] text-[#025940] transition-colors hover:bg-[#f3f7f5] disabled:opacity-40 dark:border-gray-600 dark:text-[#72A68E] dark:hover:bg-gray-700 ${FOCUS}`

const OPTIONS =
  `max-h-56 overflow-y-auto rounded-xl border bg-white dark:bg-gray-800 ${LINE}`

// ─── Damage List Panel ────────────────────────────────────────────────────────
// Shown above the log timeline in EVERY stage. The damage lines themselves can
// be added or removed at any time while the job is open (so a job opened
// without a description can still get one). Hour estimates per line stay
// editable only in the 'prep' stage — read-only everywhere else.

const MAX_DAMAGE_SUGGESTIONS = 40

function DamageEstimatesPanel({
  job,
  onUpdateDamages,
  onSaveDamageList,
  damageOptions,
  userRole,
}: {
  job: BodyshopJob
  onUpdateDamages?: (jobId: string, damages: DamageItem[]) => Promise<boolean>
  onSaveDamageList?: (jobId: string, damages: DamageItem[], reopenEstimates?: boolean) => Promise<boolean>
  damageOptions?: string[]
  userRole?: 'admin' | 'member' | 'mechanic' | 'garage_manager'
}) {
  const t = useT()
  const sourceDamages = job.damages || []
  // Content signature: the board refetches in the background, which hands this
  // panel a new array with the same lines. Only a real change should count.
  const sourceKey = JSON.stringify(sourceDamages)

  const [localDamages, setLocalDamages] = useState<DamageItem[]>(() =>
    sourceDamages.map(d => ({ ...d }))
  )
  const [saving, setSaving] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  // adminUnlocked: admin can force-edit even after estimates are locked
  const [adminUnlocked, setAdminUnlocked] = useState(false)
  const dirtyRef = useRef(false)
  dirtyRef.current = isDirty

  // Add-a-line input
  const [newDamage, setNewDamage] = useState('')
  const [showOptions, setShowOptions] = useState(false)
  const [listBusy, setListBusy] = useState(false)

  useEffect(() => {
    // The saved list changed (a line added/removed, estimates saved, or another
    // user's edit). Take it, but keep hours typed here and not yet saved.
    setLocalDamages(prev =>
      sourceDamages.map(d => {
        const mine = dirtyRef.current ? prev.find(p => p.id === d.id) : undefined
        return mine ? { ...d, estimatedHours: mine.estimatedHours } : { ...d }
      })
    )
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey])

  const canEditList = !!onSaveDamageList && !!job.id && job.status === 'open'

  if (sourceDamages.length === 0 && !canEditList) return null

  const typed = newDamage.trim().toLowerCase()
  const suggestions = (damageOptions || [])
    .filter(opt => opt.toLowerCase().includes(typed))
    .slice(0, MAX_DAMAGE_SUGGESTIONS)

  const addLine = async (description: string) => {
    const trimmed = description.trim()
    if (!trimmed || !onSaveDamageList || !job.id || listBusy) return
    setListBusy(true)
    const next: DamageItem[] = [
      ...sourceDamages,
      { id: `dmg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, description: trimmed },
    ]
    // A new line has no hours yet: re-open the estimates while estimating is
    // still ahead (queued) or in progress (prep). Later stages keep their lock.
    const reopen = job.stage === 'queued' || job.stage === 'prep'
    const ok = await onSaveDamageList(job.id, next, reopen)
    setListBusy(false)
    if (ok) {
      setNewDamage('')
      setShowOptions(false)
    }
  }

  const removeLine = async (id: string) => {
    if (!onSaveDamageList || !job.id || listBusy) return
    if (!window.confirm(t('bodyshop.job.confirmRemoveDamage'))) return
    setListBusy(true)
    await onSaveDamageList(job.id, sourceDamages.filter(d => d.id !== id), false)
    setListBusy(false)
  }

  const isPrep = job.stage === 'prep'
  const isLocked = !!job.damagesEstimated && !adminUnlocked
  // Can edit if: in prep stage AND either not yet locked, or admin has unlocked
  const canEdit = isPrep && !!onUpdateDamages && !isLocked
  const totalEstimated = localDamages.reduce((sum, d) => sum + (d.estimatedHours || 0), 0)

  const setHours = (id: string, raw: string) => {
    const num = parseFloat(raw)
    setLocalDamages(prev =>
      prev.map(d => d.id === id ? { ...d, estimatedHours: isNaN(num) ? undefined : num } : d)
    )
    setIsDirty(true)
  }

  const handleSave = async () => {
    if (!onUpdateDamages || !job.id) return
    // Warn if any damage still has no estimate
    const missing = localDamages.filter(d => !d.estimatedHours || d.estimatedHours <= 0)
    if (missing.length > 0) {
      const proceed = window.confirm(
        t(missing.length === 1 ? 'bodyshop.job.confirmMissingOne' : 'bodyshop.job.confirmMissingMany', { count: missing.length })
      )
      if (!proceed) return
    }
    setSaving(true)
    await onUpdateDamages(job.id, localDamages)
    setSaving(false)
    setIsDirty(false)
    setAdminUnlocked(false)
  }

  return (
    <Section
      title={t('bodyshop.job.damageList')}
      aside={
        <span className={`flex items-center gap-2 text-[13px] ${MUTED}`}>
          {totalEstimated > 0 && (
            <span className={`font-semibold tabular-nums ${INK}`}>
              {t('bodyshop.job.estimatedHours', { hours: formatHours(totalEstimated) })}
            </span>
          )}
          {job.damagesEstimated && (
            <span className="inline-flex items-center gap-1 text-[#1c7350] dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" aria-hidden /> {t('bodyshop.job.estimated')}
            </span>
          )}
          {!job.damagesEstimated && sourceDamages.length > 0 &&
            t(sourceDamages.length === 1 ? 'bodyshop.job.itemCountOne' : 'bodyshop.job.itemCountMany', { count: sourceDamages.length })}
          {/* Admin unlock — only while locked in prep */}
          {isLocked && isPrep && isAdminRole(userRole) && (
            <button
              onClick={() => setAdminUnlocked(true)}
              className={`h-8 rounded-lg px-2.5 font-semibold text-[#025940] hover:bg-[#eef3f0] dark:text-[#72A68E] dark:hover:bg-gray-700 ${FOCUS}`}
            >
              {t('bodyshop.common.edit')}
            </button>
          )}
        </span>
      }
    >
      {localDamages.length === 0 ? (
        <p className={`text-sm ${MUTED}`}>{t('bodyshop.job.noDamages')}</p>
      ) : (
        <ul className={`divide-y rounded-lg border divide-[#e8eeeb] dark:divide-gray-700 ${LINE}`}>
          {localDamages.map(d => (
            <li key={d.id} className="flex min-h-11 items-center gap-2 py-1 pl-3 pr-1">
              <span className={`flex-1 py-1 text-[15px] leading-snug ${INK}`}>{d.description}</span>

              {canEdit ? (
                // Editable only in prep, until the estimates are locked
                <span className="flex flex-shrink-0 items-center gap-1.5">
                  <input
                    type="number"
                    min="0"
                    step="0.25"
                    value={d.estimatedHours ?? ''}
                    onChange={e => setHours(d.id, e.target.value)}
                    placeholder="0"
                    aria-label={`${d.description}: ${t('bodyshop.move.hours')}`}
                    className={`h-9 w-16 text-center tabular-nums ${INPUT}`}
                  />
                  <span className={`text-sm ${MUTED}`}>h</span>
                </span>
              ) : d.estimatedHours != null && d.estimatedHours > 0 ? (
                <span className={`flex-shrink-0 px-1 text-sm font-semibold tabular-nums ${INK}`}>{formatHours(d.estimatedHours)}</span>
              ) : isPrep && isLocked ? (
                <span className={`flex-shrink-0 px-1 text-sm ${MUTED}`}>–</span>
              ) : null}

              {canEditList && (
                <button
                  type="button"
                  onClick={() => removeLine(d.id)}
                  disabled={listBusy}
                  aria-label={t('bodyshop.common.delete')}
                  className={ICON_BTN_DANGER}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Hours per line: hint and save */}
      {canEdit && localDamages.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className={`text-[13px] ${isDirty || adminUnlocked ? 'font-medium text-[#8a5200] dark:text-amber-300' : MUTED}`}>
            {isDirty ? t('bodyshop.job.unsavedChanges') : adminUnlocked ? t('bodyshop.job.adminEditMode') : t('bodyshop.job.enterHoursHint')}
          </span>
          <span className="flex items-center gap-2">
            {adminUnlocked && (
              <button
                onClick={() => { setAdminUnlocked(false); setLocalDamages(sourceDamages.map(d => ({ ...d }))); setIsDirty(false) }}
                className={BTN_QUIET}
              >
                {t('bodyshop.common.cancel')}
              </button>
            )}
            <button onClick={handleSave} disabled={saving || !isDirty} className={`disabled:opacity-40 ${BTN_PRIMARY}`}>
              {saving ? t('bodyshop.common.saving') : t('bodyshop.job.saveEstimates')}
            </button>
          </span>
        </div>
      )}

      {/* Add a damage line — type free text or pick from the list */}
      {canEditList && (
        <div className="mt-3 space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={newDamage}
              onChange={e => { setNewDamage(e.target.value); setShowOptions(true) }}
              onFocus={() => setShowOptions(true)}
              onBlur={() => setTimeout(() => setShowOptions(false), 150)}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); addLine(newDamage) }
                if (e.key === 'Escape') setShowOptions(false)
              }}
              placeholder={t('bodyshop.page.damagePlaceholder')}
              aria-label={t('bodyshop.page.damagePlaceholder')}
              className={`h-11 min-w-0 flex-1 ${INPUT}`}
            />
            <button
              type="button"
              onClick={() => addLine(newDamage)}
              disabled={!newDamage.trim() || listBusy}
              aria-label={t('bodyshop.common.add')}
              className={ADD_BTN}
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
          {showOptions && suggestions.length > 0 && (
            <div className={OPTIONS}>
              {suggestions.map(opt => (
                <button
                  key={opt}
                  type="button"
                  onMouseDown={e => { e.preventDefault(); addLine(opt) }}
                  className={`w-full border-b px-3 py-2.5 text-left text-sm last:border-b-0 hover:bg-[#f3f7f5] dark:hover:bg-gray-700 ${INK} ${LINE}`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Why there are no hours yet, outside prep */}
      {!isPrep && sourceDamages.length > 0 && !job.damagesEstimated && (
        <p className={`mt-2 text-[13px] ${MUTED}`}>
          {t('bodyshop.job.estimatesSetInPrep', { stage: t('bodyshop.stage.prep') })}
        </p>
      )}
    </Section>
  )
}

// ─── Sub-component: Log card ──────────────────────────────────────────────────

function LogCard({
  log,
  isToday,
  onEdit,
  onDelete,
}: {
  log: DailyLog
  isToday: boolean
  onEdit: (log: DailyLog) => void
  onDelete: (logId: string) => void
}) {
  const t = useT()
  const [expanded, setExpanded] = useState(false)
  const hasMaterials = log.materials && log.materials.length > 0
  return (
    <li className="py-1.5 pl-3 pr-1">
      <div className="flex items-center gap-2">
        <Avatar name={workedBy(log).name} className="h-8 w-8 text-xs" />
        <div className="min-w-0 flex-1">
          <p className={`truncate text-[15px] font-medium leading-snug ${INK}`}>{workedBy(log).name}</p>
          <p className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-snug ${MUTED}`}>
            <span className={isToday ? 'font-semibold text-[#025940] dark:text-[#b3f243]' : undefined}>
              {isToday ? t('bodyshop.staff.todayLabel') : formatDate(log.date)}
            </span>
            <StageChip stage={log.stage} />
          </p>
        </div>
        <span className={`flex-shrink-0 text-[15px] font-bold tabular-nums ${INK}`}>{formatHours(log.hours)}</span>
        <span className="flex flex-shrink-0">
          {hasMaterials && (
            <button
              onClick={() => setExpanded(v => !v)}
              aria-expanded={expanded}
              aria-label={t('bodyshop.job.materialsOptional')}
              className={ICON_BTN}
            >
              <Package className="h-4 w-4" />
            </button>
          )}
          <button onClick={() => onEdit(log)} aria-label={t('bodyshop.common.edit')} className={ICON_BTN}>
            <PenLine className="h-4 w-4" />
          </button>
          <button onClick={() => onDelete(log.id!)} aria-label={t('bodyshop.common.delete')} className={ICON_BTN_DANGER}>
            <Trash2 className="h-4 w-4" />
          </button>
        </span>
      </div>
      {log.notes && <p className={`mt-0.5 break-words pb-1 pl-10 pr-2 text-sm ${INK}`}>{log.notes}</p>}

      {hasMaterials && expanded && (
        <ul className="mb-1.5 ml-10 mr-2 mt-1.5 space-y-1 rounded-lg bg-[#f3f7f5] px-3 py-2 text-sm dark:bg-gray-800">
          {log.materials.map(m => (
            <li key={m.id} className="flex items-baseline gap-2">
              <span className={`flex-1 ${MUTED}`}>{m.name}</span>
              <span className={`font-medium tabular-nums ${INK}`}>{m.quantity} {m.unit}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

// ─── Sub-component: Stock Part Search ─────────────────────────────────────────

function StockPartSearch({
  organizationId,
  onSelect,
}: {
  organizationId: string | null
  onSelect: (part: StockPart) => void
}) {
  const t = useT()
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<StockPart[]>([])
  const [loading, setLoading] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const searchParts = async () => {
      if (!organizationId || search.length < 2) {
        setResults([])
        setShowDropdown(false)
        return
      }
      setLoading(true)
      try {
        const allParts = await stockService.getParts(organizationId)
        const term = search.toLowerCase().trim()
        const matches = allParts
          .filter(p => {
            const name = p.partName?.toLowerCase() || ''
            const number = p.partNumber?.toLowerCase() || ''
            return name.includes(term) || number.includes(term)
          })
          .slice(0, 8)
        setResults(matches)
        setShowDropdown(matches.length > 0)
      } catch (error) {
        console.error('Error searching parts:', error)
        setResults([])
      } finally {
        setLoading(false)
      }
    }
    const debounce = setTimeout(searchParts, 200)
    return () => clearTimeout(debounce)
  }, [search, organizationId])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelect = (part: StockPart) => {
    onSelect(part)
    setSearch('')
    setResults([])
    setShowDropdown(false)
    inputRef.current?.blur()
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#5b6f65] dark:text-gray-400" aria-hidden />
      <input
        ref={inputRef}
        placeholder={t('bodyshop.job.searchStockParts')}
        aria-label={t('bodyshop.job.searchStockParts')}
        value={search}
        onChange={e => setSearch(e.target.value)}
        onFocus={() => { if (results.length > 0) setShowDropdown(true) }}
        className={`h-11 w-full !pl-9 ${INPUT}`}
      />
      {loading && (
        <div className="absolute right-3 top-3.5">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#025940]/25 border-t-[#025940] dark:border-gray-600 dark:border-t-[#72A68E]" />
        </div>
      )}

      {showDropdown && results.length > 0 && (
        <div className={`absolute inset-x-0 z-20 mt-1.5 shadow-[0_12px_28px_-8px_rgba(1,38,25,0.3)] ${OPTIONS}`}>
          {results.map((part) => (
            <button
              key={part.id}
              onClick={() => handleSelect(part)}
              className={`w-full border-b px-3 py-2.5 text-left last:border-b-0 hover:bg-[#f3f7f5] dark:hover:bg-gray-700 ${LINE}`}
            >
              <span className={`block truncate text-sm font-semibold ${INK}`}>{part.partName}</span>
              <span className={`block text-[13px] ${MUTED}`}>
                {part.partNumber} · {part.unit === 'liters' ? `${(part.quantity * 1000).toLocaleString()} ml` : `${part.quantity} pcs`} {t('bodyshop.job.inStock')}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Sub-component: Material Line Item ────────────────────────────────────────

interface ExtendedMaterial extends MaterialLine {
  stockPartId?: string
  inStock?: number
  stockUnit?: string
  isCustom?: boolean
}

function MaterialLineItem({
  material,
  onUpdate,
  onRemove,
}: {
  material: ExtendedMaterial
  onUpdate: (id: string, field: keyof MaterialLine, value: string | number) => void
  onRemove: (id: string) => void
}) {
  const t = useT()
  return (
    <div className={`flex items-center gap-2 rounded-lg border py-1.5 pl-3 pr-1 ${LINE}`}>
      {material.isCustom ? (
        <input
          type="text"
          placeholder={t('bodyshop.job.materialNamePlaceholder')}
          aria-label={t('bodyshop.job.materialNamePlaceholder')}
          value={material.name}
          onChange={e => onUpdate(material.id, 'name', e.target.value)}
          className={`h-9 min-w-0 flex-1 ${INPUT}`}
        />
      ) : (
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm font-medium ${INK}`}>{material.name}</p>
          {material.inStock !== undefined && (
            <p className={`text-xs ${MUTED}`}>
              {material.inStock.toLocaleString()} {material.unit} {t('bodyshop.job.inStock')}
            </p>
          )}
        </div>
      )}
      <input
        type="number"
        inputMode="decimal"
        min="1"
        step={material.unit === 'ml' ? '50' : '1'}
        value={material.quantity}
        onChange={e => onUpdate(material.id, 'quantity', parseFloat(e.target.value) || 0)}
        aria-label={material.name}
        className={`h-9 w-20 text-center tabular-nums ${INPUT}`}
      />
      {material.isCustom ? (
        <input
          type="text"
          placeholder={t('bodyshop.job.unitPlaceholder')}
          aria-label={t('bodyshop.job.unitPlaceholder')}
          value={material.unit}
          onChange={e => onUpdate(material.id, 'unit', e.target.value)}
          className={`h-9 w-14 !px-1 text-center ${INPUT}`}
        />
      ) : (
        <span className={`w-8 text-center text-[13px] ${MUTED}`}>{material.unit}</span>
      )}
      <button onClick={() => onRemove(material.id)} aria-label={t('bodyshop.common.delete')} className={ICON_BTN_DANGER}>
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

// ─── Sub-component: Log form (MOBILE OPTIMIZED) ───────────────────────────────

function LogForm({
  initialDate,
  initialLog,
  defaultMechanic,
  organizationId,
  onSave,
  onCancel,
  saving,
}: {
  initialDate: string
  initialLog?: DailyLog | null
  /** Pre-picked for a new entry: the job's assigned mechanic. */
  defaultMechanic: Person | null
  organizationId: string | null
  onSave: (date: string, hours: number, notes: string, materials: MaterialLine[], mechanic: Person | null) => Promise<void>
  onCancel: () => void
  saving: boolean
}) {
  const t = useT()
  const { mechanics } = useMechanics()
  const lookup = usePersonLookup()
  const keep: Person | null = initialLog?.mechanicId
    ? { id: initialLog.mechanicId, name: initialLog.mechanicName || t('bodyshop.job.formerMechanic') }
    : defaultMechanic
  const [mechanicId, setMechanicId] = useState(initialLog ? initialLog.mechanicId ?? '' : defaultMechanic?.id ?? '')
  const showMechanic = mechanics.length > 0 || !!keep
  const [date, setDate] = useState(initialLog?.date || initialDate)
  const [hours, setHours] = useState(initialLog?.hours?.toString() || '')
  const [notes, setNotes] = useState(initialLog?.notes || '')
  const [materials, setMaterials] = useState<ExtendedMaterial[]>(
    initialLog?.materials?.map(m => ({ ...m, isCustom: false })) || []
  )

  const handleAddFromStock = (part: StockPart) => {
    const existing = materials.find(m => m.stockPartId === part.id)
    if (existing) {
      setMaterials(prev =>
        prev.map(m =>
          m.stockPartId === part.id
            ? { ...m, quantity: m.quantity + (part.unit === 'liters' ? 100 : 1) }
            : m
        )
      )
      return
    }
    const displayUnit = part.unit === 'liters' ? 'ml' : 'pcs'
    const defaultQty = part.unit === 'liters' ? 100 : 1
    const newMat: ExtendedMaterial = {
      id: crypto.randomUUID(),
      name: part.partName,
      quantity: defaultQty,
      unit: displayUnit,
      stockPartId: part.id,
      inStock: part.unit === 'liters' ? part.quantity * 1000 : part.quantity,
      stockUnit: part.unit,
      isCustom: false,
    }
    setMaterials(prev => [...prev, newMat])
  }

  const handleAddCustom = () => {
    const newMat: ExtendedMaterial = {
      id: crypto.randomUUID(),
      name: '',
      quantity: 1,
      unit: 'pcs',
      isCustom: true,
    }
    setMaterials(prev => [...prev, newMat])
  }

  const updateMaterial = (id: string, field: keyof MaterialLine, value: string | number) => {
    setMaterials(prev => prev.map(m => (m.id === id ? { ...m, [field]: value } : m)))
  }

  const removeMaterial = (id: string) => {
    setMaterials(prev => prev.filter(m => m.id !== id))
  }

  const handleSave = async () => {
    const h = parseFloat(hours)
    if (!h || h <= 0) return

    // Strip display-only fields but KEEP stockPartId for invoice integration
    const cleanMaterials: MaterialLine[] = materials
      .filter(m => m.name.trim())
      .map(({ id, name, quantity, unit, stockPartId }) => {
        const mat: MaterialLine = { id, name, quantity, unit }
        if (stockPartId) mat.stockPartId = stockPartId
        return mat
      })

    await onSave(date, h, notes, cleanMaterials, lookup(mechanicId, keep))
  }

  const hoursNum = parseFloat(hours)
  const isValid = hoursNum > 0 && !isNaN(hoursNum) && (!showMechanic || !!mechanicId)

  return (
    <div className="space-y-4 rounded-xl bg-[#f3f7f5] p-4 dark:bg-gray-800">
      <p className={`text-[15px] font-semibold ${INK}`}>
        {initialLog ? t('bodyshop.job.editEntry') : t('bodyshop.job.logHours')}
      </p>

      {showMechanic && (
        <label className="block">
          <span className={LABEL}>{t('bodyshop.move.workedBy')}</span>
          <MechanicSelect value={mechanicId} onChange={setMechanicId} keep={keep}
            placeholder={t('bodyshop.move.chooseMechanic')} />
        </label>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="block min-w-0">
          <span className={LABEL}>{t('bodyshop.job.hoursWorked')}</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.25"
            min="0.25"
            max="24"
            placeholder={t('bodyshop.job.hoursPlaceholder')}
            value={hours}
            onChange={e => setHours(e.target.value)}
            className={`h-11 w-full tabular-nums ${INPUT}`}
          />
        </label>
        <label className="block min-w-0">
          <span className={LABEL}>{t('bodyshop.job.date')}</span>
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className={`h-11 w-full ${INPUT}`}
          />
        </label>
      </div>

      <label className="block">
        <span className={LABEL}>{t('bodyshop.job.notesOptional')}</span>
        <textarea
          rows={2}
          placeholder={t('bodyshop.job.notesPlaceholder')}
          value={notes}
          onChange={e => setNotes(e.target.value)}
          className={`block w-full resize-none py-2.5 ${INPUT}`}
        />
      </label>

      <div>
        <p className={LABEL}>{t('bodyshop.job.materialsOptional')}</p>
        <StockPartSearch organizationId={organizationId} onSelect={handleAddFromStock} />

        {materials.length > 0 && (
          <div className="mt-2 space-y-2">
            {materials.map(mat => (
              <MaterialLineItem
                key={mat.id}
                material={mat}
                onUpdate={updateMaterial}
                onRemove={removeMaterial}
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={handleAddCustom}
          className={`-ml-2 mt-1 inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[#025940] hover:bg-[#e4ece8] dark:text-[#72A68E] dark:hover:bg-gray-700 ${FOCUS}`}
        >
          <Plus className="h-4 w-4" aria-hidden />
          {t('bodyshop.job.addCustomMaterial')}
        </button>
      </div>

      <div className="flex gap-2.5">
        <button onClick={onCancel} className={`flex-1 bg-white dark:bg-transparent ${BTN_QUIET}`}>{t('bodyshop.common.cancel')}</button>
        <button onClick={handleSave} disabled={!isValid || saving} className={`flex-1 disabled:opacity-40 ${BTN_PRIMARY}`}>
          {saving ? t('bodyshop.common.saving') : t('bodyshop.common.save')}
        </button>
      </div>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

interface JobDetailPanelProps {
  job: BodyshopJob
  onClose: () => void
  onStatusChange: (jobId: string, status: 'open' | 'complete') => Promise<void>
  onSaveLog: (
    jobId: string,
    date: string,
    hours: number,
    notes: string,
    materials: MaterialLine[],
    mechanic?: { id: string; name: string } | null,
    logId?: string,
  ) => Promise<boolean>
  onDeleteLog: (jobId: string, logId: string) => Promise<boolean>
  loadLogs: (jobId: string) => Promise<DailyLog[]>
  onUpdateDamages?: (jobId: string, damages: DamageItem[]) => Promise<boolean>
  // 🔧 Optional — add / remove damage lines in any stage. `damageOptions` is
  // the pick-list offered next to the free-text input.
  onSaveDamageList?: (jobId: string, damages: DamageItem[], reopenEstimates?: boolean) => Promise<boolean>
  damageOptions?: string[]
  // 📝 Optional — notes on the job, readable by everyone in the organisation.
  onAddNote?: (jobId: string, text: string) => Promise<boolean>
  onDeleteNote?: (jobId: string, noteId: string) => Promise<boolean>
  // Optional: the vehicle's damage diagram.
  /** Changes when the marks were changed elsewhere, to load them again. */
  diagramKey?: number
  onChangeDiagram?: (jobId: string, change: DiagramChange) => Promise<boolean>
  // Optional: photos of the damage, seen by everyone in the organisation.
  onAddPhotos?: (jobId: string, photos: JobPhoto[]) => Promise<boolean>
  onDeletePhoto?: (jobId: string, photoId: string) => Promise<boolean>
  // 👤 Optional — when supplied, shows the mechanic-assignment dropdown
  // and lets users (re)assign the job. Omitted by callers that don't
  // need the feature, keeping the component backward-compatible.
  onAssignMechanic?: (jobId: string, mechanic: { id: string; name: string } | null) => Promise<boolean>
}

export function JobDetailPanel({
  job,
  onClose,
  onStatusChange,
  onSaveLog,
  onDeleteLog,
  loadLogs,
  onUpdateDamages,
  onSaveDamageList,
  damageOptions,
  onAddNote,
  onDeleteNote,
  diagramKey = 0,
  onChangeDiagram,
  onAddPhotos,
  onDeletePhoto,
  onAssignMechanic,
}: JobDetailPanelProps) {
  const t = useT()
  const { user } = useAuth()
  const [organizationId, setOrganizationId] = useState<string | null>(null)
  const [logs, setLogs] = useState<DailyLog[]>([])
  const [loadingLogs, setLoadingLogs] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingLog, setEditingLog] = useState<DailyLog | null>(null)
  const [saving, setSaving] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [userRole, setUserRole] = useState<'admin' | 'member' | 'mechanic' | 'garage_manager'>('member')

  const today = todayISO()
  const photos = job.photos ?? []

  useEffect(() => {
    const loadOrg = async () => {
      if (user?.uid) {
        const profile = await userProfileService.getProfile(user.uid)
        if (profile?.organizationId) setOrganizationId(profile.organizationId)
        if (profile?.role) setUserRole(profile.role)
      }
    }
    loadOrg()
  }, [user])

  // loadLogs is a new function on every render of the page; reading it through
  // a ref keeps the time log from reloading each time the board refreshes.
  const loadLogsRef = useRef(loadLogs)
  loadLogsRef.current = loadLogs

  const fetchLogs = useCallback(async () => {
    if (!job.id) return
    setLoadingLogs(true)
    const data = await loadLogsRef.current(job.id)
    setLogs(data)
    setLoadingLogs(false)
  }, [job.id])

  // Hours can also be added from the stage-move dialog; the job's total
  // changing is the cue to re-read the log.
  useEffect(() => {
    fetchLogs()
  }, [fetchLogs, job.totalHours])

  const assigned: Person | null = job.assignedMechanicId
    ? { id: job.assignedMechanicId, name: job.assignedMechanicName || t('bodyshop.job.formerMechanic') }
    : null

  const handleSave = async (date: string, hours: number, notes: string, materials: MaterialLine[], mechanic: Person | null) => {
    if (!job.id) return
    setSaving(true)
    const ok = await onSaveLog(job.id, date, hours, notes, materials, mechanic, editingLog?.id)
    setSaving(false)
    if (ok) {
      setShowForm(false)
      setEditingLog(null)
      await fetchLogs()
    }
  }

  const handleDelete = async (logId: string) => {
    if (!job.id) return
    if (!window.confirm(t('bodyshop.job.confirmRemoveEntry'))) return
    await onDeleteLog(job.id, logId)
    await fetchLogs()
  }

  const handleEdit = (log: DailyLog) => {
    setEditingLog(log)
    setShowForm(true)
  }

  const handleToggleStatus = async () => {
    if (!job.id) return
    setCompleting(true)
    await onStatusChange(job.id, job.status === 'open' ? 'complete' : 'open')
    setCompleting(false)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white dark:bg-gray-900">
      {/* The vehicle: plate, stage and where the hours went */}
      <header className="flex-shrink-0 bg-[#012619] px-5 pb-4 pt-4">
        <div className="flex items-center gap-3">
          <Plate reg={job.vehicleRegistration} size="lg" />
          <button
            onClick={onClose}
            aria-label={t('bodyshop.common.close')}
            className="-mr-2 ml-auto inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-[#a9c4b8] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mb-4 mt-2 flex items-baseline justify-between gap-3">
          <p className="min-w-0 truncate text-[15px] text-white">
            {vehicleName(job) || t(`bodyshop.stage.${job.stage || 'queued'}`)}
          </p>
          <p className="flex-shrink-0 text-sm text-[#a9c4b8]">
            {t('bodyshop.job.total')} <span className="text-lg font-bold tabular-nums text-white">{formatHours(job.totalHours)}</span>
          </p>
        </div>
        <StageBarDetailed job={job} />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Only when the parent passed onAssignMechanic. */}
        {onAssignMechanic && job.id && (
          <MechanicAssignSection
            jobId={job.id}
            currentId={job.assignedMechanicId}
            currentName={job.assignedMechanicName}
            onAssign={onAssignMechanic}
          />
        )}

        <DamageEstimatesPanel
          job={job}
          onUpdateDamages={onUpdateDamages}
          onSaveDamageList={onSaveDamageList}
          damageOptions={damageOptions}
          userRole={userRole}
        />

        {job.id && onChangeDiagram && (
          <Section title={t('bodyshop.diagram.title')}>
            <VehicleDiagram
              key={`${job.id}-${diagramKey}`}
              orgId={job.organizationId}
              vehicle={{ vehicleId: job.vehicleId, registration: job.vehicleRegistration }}
              own={{ type: job.diagramType ?? null, pins: job.damagePins ?? [] }}
              onChangeOwn={change => onChangeDiagram(job.id!, change)}
              damageLabels={(job.damages ?? []).map(d => d.description)}
            />
          </Section>
        )}

        {job.id && (onAddPhotos || photos.length > 0) && (
          <Section
            title={t('bodyshop.photos.title')}
            aside={photos.length > 0 && <span className={`text-[13px] tabular-nums ${MUTED}`}>{photos.length} / {MAX_JOB_PHOTOS}</span>}
          >
            {/* Keyed, so an upload still running stays with its own job. */}
            <JobPhotos
              key={job.id}
              photos={photos}
              orgId={job.organizationId}
              onAdd={onAddPhotos && (added => onAddPhotos(job.id!, added))}
              onRemove={onDeletePhoto && (photo => {
                if (window.confirm(t('bodyshop.photos.confirmRemove'))) onDeletePhoto(job.id!, photo.id)
              })}
              canRemove={photo => photo.createdBy === user?.uid || isAdminRole(userRole)}
            />
          </Section>
        )}

        {/* Notes — one shared list per job, visible to all users */}
        <NotesSection
          job={job}
          currentUserId={user?.uid}
          userRole={userRole}
          onAddNote={onAddNote}
          onDeleteNote={onDeleteNote}
        />

        <Section title={t('bodyshop.job.timeLog')}>
          {/* Queued: no hours yet, only what to do next */}
          {job.status === 'open' && job.stage === 'queued' && !showForm && (
            <p className={`mb-3 text-sm ${MUTED}`}>
              <span className={`font-semibold ${INK}`}>{t('bodyshop.job.waitingInQueue')}.</span>{' '}
              {t('bodyshop.job.moveToPrepHint', { stage: t('bodyshop.stage.prep') })}
            </p>
          )}

          {job.status === 'open' && job.stage !== 'queued' && !showForm && (
            <button
              onClick={() => {
                setEditingLog(null)
                setShowForm(true)
              }}
              className={`mb-4 w-full !h-11 ${BTN_QUIET}`}
            >
              <Plus className="h-4 w-4" aria-hidden />
              {t('bodyshop.job.logHours')}
            </button>
          )}

          {showForm && (
            <div className="mb-4">
              <LogForm
                key={editingLog?.id ?? 'new'}
                initialDate={editingLog?.date || today}
                initialLog={editingLog}
                defaultMechanic={assigned}
                organizationId={organizationId}
                onSave={handleSave}
                onCancel={() => { setShowForm(false); setEditingLog(null) }}
                saving={saving}
              />
            </div>
          )}

          {loadingLogs && logs.length === 0 ? (
            <div className="flex justify-center py-8">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#025940]/25 border-t-[#025940] dark:border-gray-700 dark:border-t-[#72A68E]" />
            </div>
          ) : logs.length === 0 ? (
            <p className={`text-sm ${MUTED}`}>
              {job.stage === 'queued'
                ? t('bodyshop.job.hoursAfterPrep', { stage: t('bodyshop.stage.prep') })
                : t('bodyshop.job.noEntries')}
            </p>
          ) : (
            <ul className={`divide-y rounded-lg border divide-[#e8eeeb] dark:divide-gray-700 ${LINE}`}>
              {[...logs].reverse().map(log => (
                <LogCard
                  key={log.id}
                  log={log}
                  isToday={log.date === today}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                />
              ))}
            </ul>
          )}
        </Section>

        {logs.length > 0 && (
          <Section title={t('bodyshop.move.whoWorked')}>
            <WorkSummary logs={logs} />
          </Section>
        )}
      </div>

      <div className={`flex-shrink-0 border-t bg-[#f8faf9] px-5 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3.5 dark:bg-gray-900 ${LINE}`}>
        {job.status === 'open' ? (
          <button onClick={handleToggleStatus} disabled={completing} className={`w-full !h-11 disabled:opacity-50 ${BTN_PRIMARY}`}>
            <CheckCircle2 className="h-4 w-4" aria-hidden />
            {completing ? t('bodyshop.job.marking') : t('bodyshop.job.markComplete')}
          </button>
        ) : (
          <button onClick={handleToggleStatus} disabled={completing} className={`w-full !h-11 bg-white disabled:opacity-50 dark:bg-gray-800 ${BTN_QUIET}`}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            {completing ? t('bodyshop.job.reopening') : t('bodyshop.job.reopenJob')}
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Notes section ──────────────────────────────────────────────────────────
// A running list of notes on the job. Any user in the organisation can read
// and add them; a note can be deleted by its author or by an admin.
function NotesSection({
  job,
  currentUserId,
  userRole,
  onAddNote,
  onDeleteNote,
}: {
  job: BodyshopJob
  currentUserId?: string
  userRole?: 'admin' | 'member' | 'mechanic' | 'garage_manager'
  onAddNote?: (jobId: string, text: string) => Promise<boolean>
  onDeleteNote?: (jobId: string, noteId: string) => Promise<boolean>
}) {
  const t = useT()
  const notes = job.notes || []
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  if (!job.id || (!onAddNote && notes.length === 0)) return null

  const submit = async () => {
    if (!onAddNote || !job.id || !text.trim() || busy) return
    setBusy(true)
    const ok = await onAddNote(job.id, text)
    setBusy(false)
    if (ok) setText('')
  }

  const remove = async (noteId: string) => {
    if (!onDeleteNote || !job.id || busy) return
    if (!window.confirm(t('bodyshop.job.confirmRemoveNote'))) return
    setBusy(true)
    await onDeleteNote(job.id, noteId)
    setBusy(false)
  }

  return (
    <Section
      title={t('bodyshop.job.notes')}
      aside={<span className={`truncate text-[13px] ${MUTED}`}>{t('bodyshop.job.notesVisibleToAll')}</span>}
    >
      {notes.length === 0 ? (
        <p className={`text-sm ${MUTED}`}>{t('bodyshop.job.noNotes')}</p>
      ) : (
        <ul className="space-y-2">
          {[...notes].reverse().map(n => {
            const canDelete = !!onDeleteNote && (n.createdBy === currentUserId || isAdminRole(userRole))
            return (
              <li key={n.id} className="flex items-start gap-1 rounded-lg bg-[#fbf3d3] py-2.5 pl-3 pr-1 dark:bg-[#3a3214]">
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap break-words text-[15px] leading-snug text-[#2f270a] dark:text-[#f6ebc0]">{n.text}</p>
                  <p className="mt-1 text-[13px] text-[#6a5a1e] dark:text-[#cbbb7d]">
                    {[n.createdByName, formatDateTime(n.createdAt)].filter(Boolean).join(', ')}
                  </p>
                </div>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => remove(n.id)}
                    disabled={busy}
                    aria-label={t('bodyshop.common.delete')}
                    className={ICON_BTN_DANGER}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {onAddNote && (
        <div className="mt-3 space-y-2">
          <textarea
            rows={2}
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={t('bodyshop.job.notePlaceholder')}
            aria-label={t('bodyshop.job.notePlaceholder')}
            className={`block w-full resize-none py-2.5 ${INPUT}`}
          />
          {text.trim() && (
            <button type="button" onClick={submit} disabled={busy} className={`w-full disabled:opacity-40 ${BTN_PRIMARY}`}>
              {busy ? t('bodyshop.common.saving') : t('bodyshop.job.addNote')}
            </button>
          )}
        </div>
      )}
    </Section>
  )
}

// ─── Mechanic assignment section ────────────────────────────────────────────
// Reads the org's mechanics via useMechanics() and renders a native
// <select>. Calls onAssign with the picked mechanic's {id, name} or null
// to unassign. Preserves a previously-assigned mechanic in the dropdown even
// if they are no longer in the active list (deleted/deactivated).
function MechanicAssignSection({
  jobId,
  currentId,
  currentName,
  onAssign,
}: {
  jobId: string
  currentId?: string | null
  currentName?: string | null
  onAssign: (jobId: string, mechanic: { id: string; name: string } | null) => Promise<boolean>
}) {
  const t = useT()
  const { mechanics, loading } = useMechanics()
  const [saving, setSaving] = useState(false)

  const handleChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value
    setSaving(true)
    if (!id) {
      await onAssign(jobId, null)
    } else {
      const picked = mechanics.find(m => m.uid === id)
      await onAssign(jobId, {
        id,
        name: picked?.displayName || picked?.email || "Unknown",
      })
    }
    setSaving(false)
  }

  const orphan =
    currentId && !mechanics.some(m => m.uid === currentId)
      ? { uid: currentId, name: currentName || t('bodyshop.job.formerMechanic') }
      : null

  return (
    <Section title={t('bodyshop.job.assignedMechanic')}>
      <select
        value={currentId || ""}
        onChange={handleChange}
        disabled={loading || saving}
        aria-label={t('bodyshop.job.assignedMechanic')}
        className={`h-11 w-full ${INPUT}`}
      >
        <option value="">{t('bodyshop.job.unassigned')}</option>
        {orphan && (
          <option value={orphan.uid}>{t('bodyshop.job.noLongerActive', { name: orphan.name })}</option>
        )}
        {mechanics.map(m => (
          <option key={m.uid} value={m.uid}>
            {m.displayName || m.email}
          </option>
        ))}
      </select>
      {!loading && mechanics.length === 0 && (
        <p className={`mt-2 text-[13px] ${MUTED}`}>{t('bodyshop.job.noMechanics')}</p>
      )}
    </Section>
  )
}
