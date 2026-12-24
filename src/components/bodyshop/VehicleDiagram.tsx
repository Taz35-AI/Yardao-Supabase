// src/components/bodyshop/VehicleDiagram.tsx
// The vehicle's damage diagram. A tap anywhere on it opens a small window to
// choose the damage and add a photo, or just save the mark as it is.
//
// A fleet vehicle carries its own diagram: the same marks as on the Fleet and
// Yard pages. For any other vehicle the marks are kept on the bodyshop job.
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, ImagePlus, Loader2, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { InAppCamera } from '@/components/common/InAppCamera'
import {
  DAMAGE_PRESETS, DIAGRAM_OPTIONS, SEVERITY_CONFIG, type DamagePin, type VehicleDiagramType,
} from '@/components/common/DamageMapper/DamageMapper'
import {
  changeFleetDiagram, loadFleetDiagram, type Diagram, type DiagramChange, type FleetDiagram,
} from '@/services/vehicleDiagramService'
import { uploadDamagePhoto } from '@/services/damageSyncService'
import { useAuth } from '@/contexts/AuthContext'
import { logger } from '@/lib/logger'
import { useT } from '@/lib/i18n'
import { PhotoViewer, readFile } from './JobPhotos'
import { BTN_PRIMARY, BTN_QUIET, FOCUS, ICON_BTN, INK, INPUT, LABEL, LINE, MUTED } from './ui'

const PLAIN_MARK = 'Damage'
const KNOWN_LABELS = [PLAIN_MARK, ...DAMAGE_PRESETS]
const SEVERITIES = ['minor', 'moderate', 'severe'] as const
export const photoOf = (pin: DamagePin) => pin.photoUrl || pin.photoBase64 || null
export const knownType = (type: string | null) => DIAGRAM_OPTIONS.some(o => o.value === type)

/** Ready-made damage names are stored in English, like on the other pages. */
export function useLabelText() {
  const t = useT()
  return (label: string) => (KNOWN_LABELS.includes(label) ? t(`bodyshop.diagram.label${label}`) : label)
}

export function VehicleDiagram({ orgId, vehicle, own, onChangeOwn, damageLabels = [] }: {
  orgId: string | null
  /** The vehicle to look up in the fleet; null while it is not known. */
  vehicle: { vehicleId?: string; registration: string } | null
  /** The diagram kept on the job, for a vehicle that is not in the fleet. */
  own: Diagram
  onChangeOwn: (change: DiagramChange) => Promise<boolean> | boolean
  /** Damage already written on the job, offered as quick choices. */
  damageLabels?: string[]
}) {
  const t = useT()
  const labelText = useLabelText()
  const { user } = useAuth()
  const [fleet, setFleet] = useState<FleetDiagram | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [editing, setEditing] = useState<{ pin: DamagePin; isNew: boolean } | null>(null)
  const [viewing, setViewing] = useState<DamagePin | null>(null)
  const [savingType, setSavingType] = useState(false)

  const vehicleId = vehicle?.vehicleId
  const registration = vehicle?.registration
  const load = useCallback(() => {
    let current = true
    setFleet(null)
    if (!registration) { setState('ready'); return () => {} }
    if (!orgId) return () => {}
    setState('loading')
    loadFleetDiagram(orgId, { vehicleId, registration })
      .then(found => { if (current) { setFleet(found); setState('ready') } })
      .catch(err => {
        logger.error('VehicleDiagram: load failed', err)
        if (current) setState('failed')
      })
    return () => { current = false }
  }, [orgId, vehicleId, registration])
  useEffect(() => load(), [load])

  const diagram: Diagram = fleet ?? own
  const pins = diagram.pins

  const change = async (fn: DiagramChange): Promise<boolean> => {
    if (!fleet) return onChangeOwn(fn)
    if (!orgId || !user) return false
    try {
      setFleet(await changeFleetDiagram(orgId, fleet.vehicleId, fn, { id: user.uid, name: user.displayName || user.email || 'Unknown' }))
      return true
    } catch (err) {
      logger.error('VehicleDiagram: save failed', err)
      toast.error(t('bodyshop.diagram.saveFail'))
      return false
    }
  }

  const pickType = async (type: VehicleDiagramType | null) => {
    setSavingType(true)
    await change(d => ({ ...d, type }))
    setSavingType(false)
  }

  if (state === 'loading') {
    return <div className="flex h-24 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-[#025940] dark:text-[#72A68E]" /></div>
  }
  if (state === 'failed') {
    return (
      <div className="flex items-center justify-between gap-3">
        <p className={`text-sm ${MUTED}`}>{t('bodyshop.diagram.loadFail')}</p>
        <button type="button" onClick={load} className={BTN_QUIET}>{t('bodyshop.diagram.retry')}</button>
      </div>
    )
  }

  if (!knownType(diagram.type)) {
    return (
      <div>
        <select
          value=""
          disabled={savingType}
          onChange={e => pickType(e.target.value as VehicleDiagramType)}
          aria-label={t('bodyshop.diagram.pickType')}
          className={`h-11 w-full ${INPUT}`}
        >
          <option value="" disabled>{t('bodyshop.diagram.pickType')}</option>
          {DIAGRAM_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <p className={`mt-2 text-[13px] ${MUTED}`}>{t('bodyshop.diagram.pickHint')}</p>
      </div>
    )
  }

  const markAt = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const pct = (v: number) => Math.min(98, Math.max(2, v * 100))
    setEditing({
      isNew: true,
      pin: {
        id: `pin_${Date.now()}`,
        x: pct((e.clientX - r.left) / r.width),
        y: pct((e.clientY - r.top) / r.height),
        label: '',
        severity: 'minor',
        notes: '',
        createdAt: new Date().toISOString(),
      },
    })
  }

  // The mark being placed is drawn straight away, before it is saved.
  const shown = editing?.isNew ? [...pins, editing.pin] : pins

  return (
    <div>
      <div className={`mb-2 flex items-center justify-between gap-3 text-[13px] ${MUTED}`}>
        <span>{t('bodyshop.diagram.tapHint')}</span>
        {pins.length === 0 && (
          <button type="button" onClick={() => pickType(null)} disabled={savingType} className={`flex-shrink-0 rounded font-semibold text-[#025940] hover:underline dark:text-[#72A68E] ${FOCUS}`}>
            {t('bodyshop.diagram.change')}
          </button>
        )}
      </div>

      {/* The drawings are on white, so the frame stays white in dark mode. */}
      <div className={`flex justify-center rounded-lg border bg-white p-2 ${LINE}`}>
        <div data-testid="vehicle-diagram" onClick={markAt} className="relative w-full max-w-[340px] cursor-crosshair select-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/${diagram.type}.png`} alt={t('bodyshop.diagram.title')} draggable={false} className="pointer-events-none block h-auto w-full" />
          {shown.map((pin, i) => (
            <button
              key={pin.id}
              type="button"
              onClick={e => { e.stopPropagation(); setEditing({ pin, isNew: false }) }}
              aria-label={`${i + 1}. ${labelText(pin.label || PLAIN_MARK)}`}
              style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
              className={`absolute flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full ${FOCUS}`}
            >
              <PinNumber n={i + 1} severity={pin.severity} />
            </button>
          ))}
        </div>
      </div>

      {pins.length > 0 && (
        <ul className={`mt-3 divide-y rounded-lg border divide-[#e8eeeb] dark:divide-gray-700 ${LINE}`}>
          {pins.map((pin, i) => {
            const photo = photoOf(pin)
            return (
              <li key={pin.id} className="flex items-center gap-2 pr-2">
                <button type="button" onClick={() => setEditing({ pin, isNew: false })} className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2.5 pl-3 text-left ${FOCUS}`}>
                  <PinNumber n={i + 1} severity={pin.severity} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[15px] leading-tight ${INK}`}>{labelText(pin.label)}</span>
                    <span className={`block truncate text-[13px] ${MUTED}`}>
                      {[t(`bodyshop.diagram.${pin.severity}`), pin.notes].filter(Boolean).join(', ')}
                    </span>
                  </span>
                </button>
                {photo && (
                  <button type="button" onClick={() => setViewing(pin)} aria-label={t('bodyshop.diagram.viewPhoto')} className={`h-12 w-12 flex-shrink-0 overflow-hidden rounded-md ${FOCUS}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {editing && orgId && (
        <MarkDialog
          key={editing.pin.id}
          pin={editing.pin}
          isNew={editing.isNew}
          orgId={orgId}
          folder={fleet?.vehicleId ?? 'bodyshop'}
          damageLabels={damageLabels}
          onClose={() => setEditing(null)}
          onSave={async pin => {
            const ok = await change(d => ({
              ...d,
              pins: d.pins.some(p => p.id === pin.id) ? d.pins.map(p => (p.id === pin.id ? pin : p)) : [...d.pins, pin],
            }))
            if (ok) setEditing(null)
          }}
          onRemove={async () => {
            const ok = await change(d => ({ ...d, pins: d.pins.filter(p => p.id !== editing.pin.id) }))
            if (ok) setEditing(null)
          }}
        />
      )}
      {viewing && <PinPhoto pin={viewing} caption={labelText(viewing.label)} onClose={() => setViewing(null)} />}
    </div>
  )
}

export function PinNumber({ n, severity }: { n: number; severity: DamagePin['severity'] }) {
  const colour = (SEVERITY_CONFIG[severity] ?? SEVERITY_CONFIG.minor).dot
  return (
    <span
      style={{ backgroundColor: colour }}
      className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 border-white text-xs font-bold tabular-nums shadow-[0_1px_4px_rgba(0,0,0,0.45)] ${severity === 'severe' ? 'text-white' : 'text-[#1a1a1a]'}`}
    >
      {n}
    </span>
  )
}

function PinPhoto({ pin, caption, onClose }: { pin: DamagePin; caption: string; onClose: () => void }) {
  return (
    <PhotoViewer
      photos={[{ id: pin.id, url: photoOf(pin)!, createdAt: pin.createdAt, createdByName: caption }]}
      index={0}
      onIndex={() => {}}
      onClose={onClose}
    />
  )
}

// ─── One mark ─────────────────────────────────────────────────────────────────
// Opens over the page: centred on a computer, from the bottom on a phone.

function MarkDialog({ pin, isNew, orgId, folder, damageLabels, onSave, onRemove, onClose }: {
  pin: DamagePin
  isNew: boolean
  orgId: string
  folder: string
  damageLabels: string[]
  onSave: (pin: DamagePin) => Promise<void>
  onRemove: () => Promise<void>
  onClose: () => void
}) {
  const t = useT()
  const labelText = useLabelText()
  const quick = [...DAMAGE_PRESETS, ...new Set(damageLabels.filter(l => !KNOWN_LABELS.includes(l)))]
  const [draft, setDraft] = useState(pin)
  const [typed, setTyped] = useState(quick.includes(pin.label) || pin.label === PLAIN_MARK ? '' : pin.label)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState(false)
  const [viewPhoto, setViewPhoto] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const photo = photoOf(draft)
  const set = (patch: Partial<DamagePin>) => setDraft(d => ({ ...d, ...patch }))

  useEffect(() => { boxRef.current?.focus() }, [])

  const addPhoto = async (source: File | string) => {
    setUploading(true)
    try {
      const data = typeof source === 'string' ? source : await readFile(source)
      set({ photoUrl: await uploadDamagePhoto(orgId, folder, draft.id, data), photoBase64: undefined })
    } catch (err) {
      logger.error('MarkDialog: photo upload failed', err)
      toast.error(t('bodyshop.photos.uploadFail', { count: 1 }))
    } finally {
      setUploading(false)
    }
  }

  const run = async (action: () => Promise<void>) => {
    if (busy || uploading) return
    setBusy(true)
    await action()
    setBusy(false)
  }

  const chip = (on: boolean) =>
    `min-h-10 rounded-lg border px-3 py-1.5 text-left text-sm font-medium transition-colors ${FOCUS} ${
      on
        ? 'border-[#012619] bg-[#012619] text-white dark:border-[#72A68E] dark:bg-[#72A68E] dark:text-[#012619]'
        : `border-[#c8d5ce] hover:bg-[#f3f7f5] dark:border-gray-600 dark:hover:bg-gray-700 ${INK}`
    }`

  return createPortal(
    <div
      className="fixed inset-0 z-[90000] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget && !busy) onClose() }}
    >
      <div
        ref={boxRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mark-title"
        onKeyDown={e => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); onClose() } }}
        className={`flex max-h-[92dvh] w-full flex-col rounded-t-2xl border bg-white shadow-[0_16px_40px_-8px_rgba(1,38,25,0.35)] outline-none dark:bg-gray-800 sm:max-w-md sm:rounded-2xl ${LINE}`}
      >
        <div className={`flex items-center justify-between border-b py-3 pl-5 pr-3 ${LINE}`}>
          <h3 id="mark-title" className={`text-base font-semibold ${INK}`}>{t(isNew ? 'bodyshop.diagram.mark' : 'bodyshop.diagram.edit')}</h3>
          <button type="button" onClick={onClose} disabled={busy} aria-label={t('bodyshop.common.close')} className={ICON_BTN}><X className="h-[18px] w-[18px]" /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div>
            <p className={LABEL}>{t('bodyshop.diagram.damage')}</p>
            <div className="flex flex-wrap gap-2">
              {quick.map(label => (
                <button key={label} type="button" aria-pressed={draft.label === label} onClick={() => { setTyped(''); set({ label: draft.label === label ? '' : label }) }} className={chip(draft.label === label)}>
                  {labelText(label)}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={typed}
              onChange={e => { setTyped(e.target.value); set({ label: e.target.value }) }}
              placeholder={t('bodyshop.diagram.typeOther')}
              aria-label={t('bodyshop.diagram.typeOther')}
              className={`mt-2 h-11 w-full ${INPUT}`}
            />
          </div>

          <div>
            <p className={LABEL}>{t('bodyshop.diagram.severity')}</p>
            <div className="grid grid-cols-3 gap-2">
              {SEVERITIES.map(s => (
                <button key={s} type="button" aria-pressed={draft.severity === s} onClick={() => set({ severity: s })} className={`flex items-center gap-1.5 !px-2 ${chip(draft.severity === s)}`}>
                  <span className="h-3 w-3 flex-shrink-0 rounded-full border border-white" style={{ backgroundColor: SEVERITY_CONFIG[s].dot }} />
                  <span className="truncate">{t(`bodyshop.diagram.${s}`)}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className={LABEL}>{t('bodyshop.diagram.photo')} {t('bodyshop.common.optional')}</p>
            {uploading ? (
              <div className="flex h-24 w-24 items-center justify-center rounded-lg bg-[#e8eeeb] dark:bg-gray-900">
                <Loader2 className="h-5 w-5 animate-spin text-[#025940] dark:text-[#72A68E]" aria-label={t('bodyshop.photos.uploading')} />
              </div>
            ) : photo ? (
              <div className="relative h-24 w-24">
                <button type="button" onClick={() => setViewPhoto(true)} aria-label={t('bodyshop.diagram.viewPhoto')} className={`h-full w-full overflow-hidden rounded-lg ${FOCUS}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo} alt="" className="h-full w-full object-cover" />
                </button>
                <button type="button" onClick={() => set({ photoUrl: undefined, photoBase64: undefined })} aria-label={t('bodyshop.diagram.removePhoto')} className={`absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-red-600 ${FOCUS}`}>
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} className={`!h-11 flex-1 ${BTN_QUIET}`}><ImagePlus className="h-4 w-4" aria-hidden />{t('bodyshop.diagram.uploadOne')}</button>
                <button type="button" onClick={() => setCamera(true)} className={`!h-11 flex-1 ${BTN_QUIET}`}><Camera className="h-4 w-4" aria-hidden />{t('bodyshop.photos.camera')}</button>
              </div>
            )}
            {/* No `capture`: that would open the phone's camera app. */}
            <input ref={fileRef} type="file" accept="image/*" tabIndex={-1} aria-hidden className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addPhoto(f) }} />
          </div>

          <div>
            <label htmlFor="mark-notes" className={LABEL}>{t('bodyshop.diagram.notes')} {t('bodyshop.common.optional')}</label>
            <input id="mark-notes" type="text" value={draft.notes ?? ''} onChange={e => set({ notes: e.target.value })} className={`h-11 w-full ${INPUT}`} />
          </div>
        </div>

        <div className={`flex gap-2.5 border-t px-5 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3.5 ${LINE}`}>
          {isNew ? (
            <button type="button" onClick={onClose} disabled={busy} className={`!h-11 flex-1 ${BTN_QUIET}`}>{t('bodyshop.common.cancel')}</button>
          ) : (
            <button
              type="button"
              disabled={busy || uploading}
              onClick={() => { if (window.confirm(t('bodyshop.diagram.confirmRemove'))) run(onRemove) }}
              className={`inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-red-200 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-40 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-900/30 ${FOCUS}`}
            >
              <Trash2 className="h-4 w-4" aria-hidden />{t('bodyshop.diagram.remove')}
            </button>
          )}
          <button type="button" disabled={busy || uploading} onClick={() => run(() => onSave({ ...draft, label: draft.label.trim() || PLAIN_MARK }))} className={`!h-11 flex-1 disabled:opacity-40 ${BTN_PRIMARY}`}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : t('bodyshop.common.save')}
          </button>
        </div>
      </div>

      {camera && <InAppCamera taken={0} remaining={1} onPhoto={shot => { setCamera(false); addPhoto(shot) }} onClose={() => setCamera(false)} />}
      {viewPhoto && photo && <PinPhoto pin={draft} caption={labelText(draft.label)} onClose={() => setViewPhoto(false)} />}
    </div>,
    document.body,
  )
}
