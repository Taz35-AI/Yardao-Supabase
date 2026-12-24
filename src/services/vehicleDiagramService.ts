// src/services/vehicleDiagramService.ts
// A fleet vehicle's own damage diagram, for pages that work on it outside the
// Fleet and Yard forms (the Bodyshop). The marks are the same `damage_pins` those
// pages use, so a change here shows up there and the other way round.

import { supabase } from '@/lib/supabaseClient'
import { vehicleService } from '@/lib/firestore'
import { DamageSyncService } from '@/services/damageSyncService'
import type { DamagePin, VehicleDiagramType } from '@/components/common/DamageMapper/DamageMapper'

export interface Diagram {
  type: VehicleDiagramType | null
  pins: DamagePin[]
}

/** A change to a diagram, applied to its latest saved version. */
export type DiagramChange = (current: Diagram) => Diagram

export interface FleetDiagram extends Diagram {
  vehicleId: string
}

const toDiagram = (row: { vehicle_diagram_type?: unknown; damage_pins?: unknown }): Diagram => ({
  type: (row.vehicle_diagram_type as VehicleDiagramType) || null,
  pins: Array.isArray(row.damage_pins) ? (row.damage_pins as DamagePin[]) : [],
})

async function readById(orgId: string, vehicleId: string): Promise<FleetDiagram | null> {
  const { data, error } = await supabase
    .from('vehicles')
    .select('id, vehicle_diagram_type, damage_pins')
    .eq('organization_id', orgId)
    .eq('id', vehicleId)
    .maybeSingle()
  if (error) throw error
  return data ? { vehicleId: data.id as string, ...toDiagram(data) } : null
}

const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i

/** The fleet vehicle's diagram, or null when the vehicle is not in the fleet. */
export async function loadFleetDiagram(
  orgId: string,
  vehicle: { vehicleId?: string; registration: string },
): Promise<FleetDiagram | null> {
  if (vehicle.vehicleId && UUID.test(vehicle.vehicleId)) {
    const found = await readById(orgId, vehicle.vehicleId)
    if (found) return found
  }
  const byReg = await vehicleService.getVehicleByRegistration(orgId, vehicle.registration)
  return byReg?.id ? readById(orgId, byReg.id) : null
}

/** Re-reads the vehicle first, so a mark somebody else just added is kept. */
export async function changeFleetDiagram(
  orgId: string,
  vehicleId: string,
  change: DiagramChange,
  user: { id: string; name: string },
): Promise<FleetDiagram> {
  const current = await readById(orgId, vehicleId)
  if (!current) throw new Error('Vehicle not found')
  const next = change(current)

  if (next.type !== current.type) {
    const patch = { vehicle_diagram_type: next.type }
    const { error } = await supabase.from('vehicles').update(patch).eq('id', vehicleId)
    if (error) throw error
    const { error: yardError } = await supabase
      .from('checked_in_vehicles').update(patch).eq('organization_id', orgId).eq('vehicle_id', vehicleId)
    if (yardError) throw yardError
  }
  if (next.pins !== current.pins) {
    const result = await DamageSyncService.syncDamageFromYardToFleet(vehicleId, next.pins, orgId, user.id, user.name, true)
    if (!result.success) throw new Error(result.error)
  }
  return { vehicleId, ...next }
}
