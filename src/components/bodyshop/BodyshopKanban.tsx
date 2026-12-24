// src/components/bodyshop/BodyshopKanban.tsx
// The desktop drag-and-drop board. Phones use the card list in the page itself.
'use client'

import { useState } from 'react'
import {
  DndContext,
  DragOverlay,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  DragStartEvent,
  DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Trash2, GripVertical, StickyNote } from 'lucide-react'
import type { BodyshopJob, BodyshopStage } from '@/types/bodyshop'
import { BODYSHOP_STAGES } from '@/types/bodyshop'
import { useT } from '@/lib/i18n'
import { Avatar, FOCUS, INK, MUTED, PhotoCount, Plate, StageBar, formatHours, stageVar, vehicleName } from './ui'

const STAGES: BodyshopStage[] = BODYSHOP_STAGES

// Damage lines shown on a card before the rest collapse into "+N more".
const MAX_CARD_DAMAGES = 3

// ─── Card ─────────────────────────────────────────────────────────────────────

function JobCard({
  job,
  onClick,
  onDelete,
  selected,
  queuePosition,
}: {
  job: BodyshopJob
  onClick: () => void
  onDelete: () => void
  selected: boolean
  /** Place in the queue, shown on queued jobs only. */
  queuePosition?: number
}) {
  const t = useT()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: job.id!,
    data: { job, type: 'job' },
  })
  const style = { transform: CSS.Transform.toString(transform), transition }

  const stageHours = job.stageHours?.[job.stage] || 0
  const damages = job.damages || []
  const notes = job.notes || []
  const latestNote = notes.length > 0 ? notes[notes.length - 1] : null
  const name = vehicleName(job)
  // A car still waiting in the queue has no progress or hours to show.
  const started = job.stage !== 'queued' || job.totalHours > 0

  if (isDragging) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="h-24 rounded-xl border-2 border-dashed border-[#025940]/40 bg-[#025940]/10 dark:border-[#72A68E]/50 dark:bg-[#72A68E]/10"
      />
    )
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative rounded-xl border bg-white transition-colors dark:bg-gray-800 ${
        selected
          ? 'border-[#025940] ring-1 ring-[#025940] dark:border-[#72A68E] dark:ring-[#72A68E]'
          : 'border-[#d5dfda] hover:border-[#8fb0a1] dark:border-gray-700 dark:hover:border-gray-500'
      }`}
    >
      <button onClick={onClick} className={`block w-full rounded-xl p-3 text-left ${FOCUS}`}>
        {/* Right padding keeps the plate clear of the drag handle. */}
        <div className="flex items-center gap-2 pr-7">
          {queuePosition !== undefined && (
            <span className={`text-sm font-bold tabular-nums ${INK}`}>{queuePosition}</span>
          )}
          <Plate reg={job.vehicleRegistration} />
        </div>
        {name && <p className={`mt-1.5 truncate text-[13px] ${MUTED}`}>{name}</p>}

        {damages.length > 0 && (
          <ul className={`mt-2 space-y-0.5 text-[13px] leading-snug ${INK}`}>
            {damages.slice(0, MAX_CARD_DAMAGES).map(d => (
              <li key={d.id} className="truncate" title={d.description}>{d.description}</li>
            ))}
            {damages.length > MAX_CARD_DAMAGES && (
              <li className={MUTED}>{t('bodyshop.kanban.moreDamages', { count: damages.length - MAX_CARD_DAMAGES })}</li>
            )}
          </ul>
        )}

        <PhotoCount job={job} />

        {latestNote && (
          <p className="mt-2 flex items-start gap-1.5 rounded-md bg-[#fbf3d3] px-2 py-1.5 text-[13px] leading-snug text-[#4d400f] dark:bg-[#3a3214] dark:text-[#f1e3ab]">
            <StickyNote className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />
            <span className="line-clamp-2 break-words">
              {latestNote.text}
              {notes.length > 1 && <span className="font-semibold"> (+{notes.length - 1})</span>}
            </span>
          </p>
        )}

        {started && <div className="mt-3"><StageBar job={job} /></div>}

        {(started || job.assignedMechanicName) && <div className="mt-2 flex items-center justify-between gap-2">
          {job.assignedMechanicName ? (
            <span className={`flex min-w-0 items-center gap-1.5 text-[13px] ${INK}`}>
              <Avatar name={job.assignedMechanicName} />
              <span className="truncate">{job.assignedMechanicName}</span>
            </span>
          ) : <span />}
          <span className={`flex-shrink-0 whitespace-nowrap text-sm font-bold tabular-nums ${INK}`}>{started && formatHours(job.totalHours)}</span>
        </div>}
        {stageHours > 0 && stageHours !== job.totalHours && (
          <p className={`mt-1 text-right text-xs ${MUTED}`}>
            {t('bodyshop.kanban.inThisStage', { duration: formatHours(stageHours) })}
          </p>
        )}
      </button>

      <div
        {...attributes}
        {...listeners}
        className={`absolute right-1 top-1.5 flex h-9 w-8 cursor-grab touch-none items-center justify-center rounded-lg text-[#8fa398] hover:bg-[#eef3f0] hover:text-[#012619] active:cursor-grabbing dark:text-gray-500 dark:hover:bg-gray-700 dark:hover:text-white ${FOCUS}`}
      >
        <GripVertical className="h-4 w-4" aria-hidden />
      </div>
      <button
        onClick={onDelete}
        aria-label={t('bodyshop.common.delete')}
        className={`absolute right-1 top-10 flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#5b6f65] opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 focus-visible:opacity-100 group-hover:opacity-100 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-red-900/40 dark:hover:text-red-400 [@media(hover:none)]:opacity-100 ${FOCUS}`}
      >
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </div>
  )
}

function DragOverlayCard({ job }: { job: BodyshopJob }) {
  const name = vehicleName(job)
  return (
    <div className="w-56 rotate-2 rounded-xl border-2 border-[#025940] bg-white p-3 shadow-[0_18px_36px_-10px_rgba(1,38,25,0.45)] dark:border-[#72A68E] dark:bg-gray-800">
      <Plate reg={job.vehicleRegistration} />
      {name && <p className={`mt-1.5 truncate text-[13px] ${MUTED}`}>{name}</p>}
    </div>
  )
}

// ─── Column ───────────────────────────────────────────────────────────────────
// The header is a paint swatch: the stage's colour, its name and how many cars.

function Column({
  stage,
  jobs,
  selectedJobId,
  onJobClick,
  onJobDelete,
}: {
  stage: BodyshopStage
  jobs: BodyshopJob[]
  selectedJobId?: string | null
  onJobClick: (job: BodyshopJob) => void
  onJobDelete: (job: BodyshopJob) => void
}) {
  const t = useT()
  const { setNodeRef, isOver } = useDroppable({ id: stage, data: { type: 'column', stage } })
  const isQueued = stage === 'queued'
  const sortedJobs = isQueued
    ? [...jobs].sort((a, b) => (a.priority || 999) - (b.priority || 999))
    : jobs
  const hours = jobs.reduce((sum, j) => sum + (j.stageHours?.[stage] || 0), 0)

  return (
    <section
      ref={setNodeRef}
      style={stageVar(stage)}
      className={`flex min-h-[60vh] min-w-[196px] max-w-[340px] flex-1 flex-col overflow-hidden rounded-xl transition-colors ${
        isOver
          ? 'bg-[color-mix(in_srgb,var(--stage)_18%,white)] ring-2 ring-[var(--stage)] dark:bg-[color-mix(in_srgb,var(--stage)_30%,#111827)]'
          : 'bg-[#e8eeeb] dark:bg-gray-900'
      }`}
    >
      <header className="flex items-end justify-between gap-2 bg-[var(--stage)] px-3 pb-2.5 pt-5 text-white">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold leading-tight text-white">{t(`bodyshop.stage.${stage}`)}</h2>
          <p className="h-[18px] text-[13px] leading-[18px] tabular-nums text-white/90">{hours > 0 ? formatHours(hours) : ''}</p>
        </div>
        <span className="text-3xl font-semibold leading-none tabular-nums">{jobs.length}</span>
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto p-2">
        {sortedJobs.length === 0 ? (
          <div className={`flex h-24 items-center justify-center rounded-xl border border-dashed border-[#b4c4bc] text-[13px] dark:border-gray-700 ${MUTED}`}>
            {t('bodyshop.kanban.dropHere')}
          </div>
        ) : (
          <SortableContext items={sortedJobs.map(j => j.id!)} strategy={verticalListSortingStrategy}>
            {sortedJobs.map((job, index) => (
              <JobCard
                key={job.id}
                job={job}
                onClick={() => onJobClick(job)}
                onDelete={() => onJobDelete(job)}
                selected={job.id === selectedJobId}
                queuePosition={isQueued ? index + 1 : undefined}
              />
            ))}
          </SortableContext>
        )}
      </div>
    </section>
  )
}

// ─── Board ────────────────────────────────────────────────────────────────────

interface BodyshopKanbanProps {
  jobs: BodyshopJob[]
  /** The job open in the side panel, outlined on the board. */
  selectedJobId?: string | null
  onMoveToStage: (jobId: string, stage: BodyshopStage) => void
  onReorderQueue: (jobIds: string[]) => void
  onJobClick: (job: BodyshopJob) => void
  onJobDelete: (job: BodyshopJob) => void
}

export function BodyshopKanban({
  jobs,
  selectedJobId,
  onMoveToStage,
  onReorderQueue,
  onJobClick,
  onJobDelete,
}: BodyshopKanbanProps) {
  const [activeJob, setActiveJob] = useState<BodyshopJob | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  const jobsByStage = STAGES.reduce((acc, stage) => {
    acc[stage] = jobs.filter(j => j.stage === stage && j.status === 'open')
    return acc
  }, {} as Record<BodyshopStage, BodyshopJob[]>)

  const queuedJobs = [...jobsByStage.queued].sort((a, b) => (a.priority || 999) - (b.priority || 999))

  const handleDragStart = (event: DragStartEvent) => {
    setActiveJob(event.active.data.current?.job as BodyshopJob)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveJob(null)
    if (!over) return

    const dragged = active.data.current?.job as BodyshopJob
    const overId = over.id as string

    // Dropped on a column, overId is the stage name; on a card, that job's id.
    const newStage: BodyshopStage | undefined = STAGES.includes(overId as BodyshopStage)
      ? (overId as BodyshopStage)
      : jobs.find(j => j.id === overId)?.stage
    if (!newStage) return

    // A move opens the stage-move dialog, which asks for hours and mechanic.
    if (dragged.stage !== newStage) {
      onMoveToStage(dragged.id!, newStage)
      return
    }

    // Reordering within the queue
    if (newStage === 'queued') {
      const oldIndex = queuedJobs.findIndex(j => j.id === dragged.id)
      const newIndex = queuedJobs.findIndex(j => j.id === overId)
      if (oldIndex !== newIndex && newIndex !== -1) {
        onReorderQueue(arrayMove(queuedJobs, oldIndex, newIndex).map(j => j.id!))
      }
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex gap-3 overflow-x-auto pb-3">
        {STAGES.map(stage => (
          <Column
            key={stage}
            stage={stage}
            jobs={jobsByStage[stage]}
            selectedJobId={selectedJobId}
            onJobClick={onJobClick}
            onJobDelete={onJobDelete}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>{activeJob ? <DragOverlayCard job={activeJob} /> : null}</DragOverlay>
    </DndContext>
  )
}
