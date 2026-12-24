// src/components/bodyshop/FixedMarks.tsx
// When a job is completed: which marks on the vehicle's diagram are fixed.
// Tick them in the list or on the drawing, one by one or all together. Nothing is
// ticked to begin with, so a mark never disappears by accident.
'use client'

import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import type { DamagePin } from '@/components/common/DamageMapper/DamageMapper'
import { loadFleetDiagram, type Diagram } from '@/services/vehicleDiagramService'
import { logger } from '@/lib/logger'
import { useT } from '@/lib/i18n'
import type { BodyshopJob } from '@/types/bodyshop'
import { PinNumber, knownType, photoOf, useLabelText } from './VehicleDiagram'
import { FOCUS, INK, LINE, MUTED } from './ui'

export interface JobDiagram extends Diagram {
  /** The fleet vehicle that carries the marks; null when the job does. */
  vehicleId: string | null
}

export function useJobDiagram(job: BodyshopJob, enabled: boolean) {
  const [state, setState] = useState<JobDiagram | 'loading' | 'failed'>('loading')
  useEffect(() => {
    if (!enabled) return
    let current = true
    loadFleetDiagram(job.organizationId, { vehicleId: job.vehicleId, registration: job.vehicleRegistration })
      .then(fleet => {
        if (current) setState(fleet ?? { vehicleId: null, type: job.diagramType ?? null, pins: job.damagePins ?? [] })
      })
      .catch(err => {
        logger.error('useJobDiagram: load failed', err)
        if (current) setState('failed')
      })
    return () => { current = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id, enabled])
  return state
}

export function FixedMarks({ diagram, fixed, onChange }: {
  diagram: JobDiagram
  fixed: string[]
  onChange: (ids: string[]) => void
}) {
  const t = useT()
  const labelText = useLabelText()
  const { pins, type } = diagram
  const all = fixed.length === pins.length
  const toggle = (pin: DamagePin) =>
    onChange(fixed.includes(pin.id) ? fixed.filter(id => id !== pin.id) : [...fixed, pin.id])

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={`text-sm font-semibold ${INK}`}>{t('bodyshop.fixed.title')}</p>
          <p className={`mt-0.5 text-[13px] ${MUTED}`}>{t('bodyshop.fixed.hint')}</p>
        </div>
        <button
          type="button"
          onClick={() => onChange(all ? [] : pins.map(p => p.id))}
          className={`-my-1 min-h-9 flex-shrink-0 rounded px-1 text-sm font-semibold text-[#025940] hover:underline dark:text-[#72A68E] ${FOCUS}`}
        >
          {t(all ? 'bodyshop.fixed.none' : 'bodyshop.fixed.all')}
        </button>
      </div>

      {knownType(type) && (
        <div className={`mt-3 flex justify-center rounded-lg border bg-white p-2 ${LINE}`}>
          <div className="relative w-full max-w-[220px] select-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/${type}.png`} alt="" draggable={false} className="block h-auto w-full" />
            {pins.map((pin, i) => (
              <button
                key={pin.id}
                type="button"
                tabIndex={-1}
                aria-hidden
                onClick={() => toggle(pin)}
                style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                className="absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
              >
                {fixed.includes(pin.id) ? (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#025940] text-white shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  </span>
                ) : (
                  <PinNumber n={i + 1} severity={pin.severity} />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <ul className={`mt-3 divide-y rounded-lg border divide-[#e8eeeb] dark:divide-gray-700 ${LINE}`}>
        {pins.map((pin, i) => {
          const photo = photoOf(pin)
          return (
            <li key={pin.id}>
              <label className="flex min-h-[52px] cursor-pointer items-center gap-3 px-3 py-2">
                <input
                  type="checkbox"
                  checked={fixed.includes(pin.id)}
                  onChange={() => toggle(pin)}
                  className="h-5 w-5 flex-shrink-0 accent-[#025940]"
                />
                <PinNumber n={i + 1} severity={pin.severity} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[15px] leading-tight ${INK}`}>{labelText(pin.label)}</span>
                  <span className={`block truncate text-[13px] ${MUTED}`}>
                    {[t(`bodyshop.diagram.${pin.severity}`), pin.notes].filter(Boolean).join(', ')}
                  </span>
                </span>
                {photo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="" loading="lazy" className="h-10 w-10 flex-shrink-0 rounded-md object-cover" />
                )}
              </label>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
