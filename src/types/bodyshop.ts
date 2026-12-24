// src/types/bodyshop.ts

import type { DamagePin, VehicleDiagramType } from '@/components/common/DamageMapper/DamageMapper'

export type BodyshopStage = 'queued' | 'prep' | 'paint' | 'polish' | 'finishing'

// Kanban column order — the single source of truth for every stage list.
export const BODYSHOP_STAGES: BodyshopStage[] = ['queued', 'prep', 'paint', 'polish', 'finishing']

export interface StageHours {
  queued: number
  prep: number
  paint: number
  polish: number
  finishing: number
}

export const EMPTY_STAGE_HOURS: StageHours = {
  queued: 0,
  prep: 0,
  paint: 0,
  polish: 0,
  finishing: 0,
}

export interface DamageItem {
  id: string
  description: string   // free text or from dropdown
  estimatedHours?: number  // set by prep technician
}

// A note left on a job. Everyone in the organisation can read them.
export interface JobNote {
  id: string
  text: string
  createdBy: string
  createdByName: string
  createdAt: string
}

// A photo on a job (damage, or a marked-up diagram). The file is in Storage;
// only its link is kept here.
export interface JobPhoto {
  id: string
  url: string
  createdAt: string
  createdBy?: string
  createdByName?: string
}

export const MAX_JOB_PHOTOS = 25

export interface MaterialLine {
  id: string
  name: string
  quantity: number
  unit: string
  stockPartId?: string  // ✅ NEW: Links to stockParts collection for invoice integration
}

export interface DailyLog {
  id?: string
  date: string
  hours: number
  notes?: string
  materials: MaterialLine[]
  stage: BodyshopStage
  loggedBy: string
  loggedByName: string
  createdAt: string
  updatedAt?: string
  // 👷 The mechanic who did the hours. Empty on entries saved before this was
  // recorded; those fall back to the person who logged them.
  mechanicId?: string | null
  mechanicName?: string | null
}

/** Who did the hours on an entry, for grouping and display. */
export function workedBy(log: Pick<DailyLog, 'mechanicId' | 'mechanicName' | 'loggedBy' | 'loggedByName'>) {
  if (log.mechanicId) return { key: `m:${log.mechanicId}`, name: log.mechanicName || 'Unknown' }
  return { key: `u:${log.loggedBy || 'unknown'}`, name: log.loggedByName || 'Unknown' }
}

export interface BodyshopJob {
  id?: string
  vehicleRegistration: string
  vehicleId?: string
  vehicleMake?: string
  vehicleModel?: string
  status: 'open' | 'complete'
  stage: BodyshopStage
  priority: number // Lower = higher priority (1 is top)
  stageHours: StageHours
  totalHours: number
  organizationId: string
  createdBy: string
  createdByName: string
  createdAt: string
  completedAt?: string
  completedBy?: string
  damages?: DamageItem[]
  damagesEstimated?: boolean  // true once prep tech has saved estimates — locks the panel
  notes?: JobNote[]
  photos?: JobPhoto[]
  // The damage diagram of a vehicle that is NOT in the fleet. A fleet vehicle
  // carries its own (vehicles.damage_pins), see vehicleDiagramService.
  diagramType?: VehicleDiagramType | null
  damagePins?: DamagePin[]

  // 👤 Mechanic assignment — optional. When set, identifies the mechanic
  // responsible for this job. Both fields written together (or both cleared)
  // by the assignment UI.
  assignedMechanicId?: string | null
  assignedMechanicName?: string | null
}

export const STAGE_CONFIG: Record<BodyshopStage, { label: string; color: string; bgColor: string }> = {
  // Paint-chip colours: each carries white text, and its tint carries the colour.
  queued: { label: 'Queued', color: '#66736d', bgColor: '#eef1ef' },
  prep: { label: 'Prep', color: '#a9620a', bgColor: '#f8ecd9' },
  paint: { label: 'Paint', color: '#2b5da8', bgColor: '#e0e9f6' },
  polish: { label: 'Polish', color: '#75479a', bgColor: '#eee6f5' },
  finishing: { label: 'Finishing', color: '#1c7350', bgColor: '#dcefe6' },
}

// Stage styling that never throws: a job can carry a stage this build does not
// know (an older cached app after a new stage was added).
export function stageConfigFor(stage: string | undefined | null) {
  return STAGE_CONFIG[stage as BodyshopStage] ?? STAGE_CONFIG.queued
}
