// src/components/bodyshop/JobPhotos.tsx
// Photos on a bodyshop job: damage photos or a diagram with the damage marked.
// Uploaded the same way as the damage and walk-around photos: shrunk, sent to
// the `damage-photos` bucket, and only the link is kept on the job.
'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, ChevronLeft, ChevronRight, ImagePlus, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { InAppCamera } from '@/components/common/InAppCamera'
import { uploadDamagePhoto } from '@/services/damageSyncService'
import { logger } from '@/lib/logger'
import { useT } from '@/lib/i18n'
import { MAX_JOB_PHOTOS, type JobPhoto } from '@/types/bodyshop'
import { BTN_QUIET, FOCUS, MUTED } from './ui'

// Few at a time: each phone photo needs a lot of memory while it is shrunk, and
// every finished group is saved at once, so a lost signal costs little.
const GROUP = 3
// Wider than the damage-pin photos, so writing on a diagram stays readable.
const PHOTO_WIDTH = 1600

export function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function JobPhotos({ photos, orgId, onAdd, onRemove, canRemove, onBusyChange }: {
  photos: JobPhoto[]
  orgId: string | null
  /** Receives each group of uploaded photos; false stops the rest. */
  onAdd?: (photos: JobPhoto[]) => Promise<boolean> | boolean
  onRemove?: (photo: JobPhoto) => void
  canRemove?: (photo: JobPhoto) => boolean
  onBusyChange?: (busy: boolean) => void
}) {
  const t = useT()
  const [pending, setPending] = useState(0)
  const [cameraShots, setCameraShots] = useState<number | null>(null)
  const [viewing, setViewing] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const room = Math.max(0, MAX_JOB_PHOTOS - photos.length - pending)

  const busyRef = useRef(onBusyChange)
  busyRef.current = onBusyChange
  useEffect(() => { busyRef.current?.(pending > 0) }, [pending])

  const upload = async (source: File | string): Promise<JobPhoto> => {
    const id = `photo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const data = typeof source === 'string' ? source : await readFile(source)
    const url = await uploadDamagePhoto(orgId!, 'bodyshop', id, data, PHOTO_WIDTH)
    return { id, url, createdAt: new Date().toISOString() }
  }

  const addAll = (picked: (File | string)[]) => {
    if (!onAdd || !orgId || picked.length === 0) return
    const sources = picked.slice(0, room)
    if (picked.length > room) toast.error(t('bodyshop.photos.limit', { max: MAX_JOB_PHOTOS, count: picked.length - room }))
    if (sources.length === 0) return
    setPending(n => n + sources.length)
    // One batch after another, so two batches never save over each other.
    queue.current = queue.current.then(async () => {
      let failed = 0
      let left = sources.length
      try {
        for (let i = 0; i < sources.length; i += GROUP) {
          const group = sources.slice(i, i + GROUP)
          const results = await Promise.allSettled(group.map(upload))
          const done = results.flatMap(r => (r.status === 'fulfilled' ? [r.value] : []))
          results.forEach(r => { if (r.status === 'rejected') logger.error('JobPhotos: upload failed', r.reason) })
          failed += group.length - done.length
          if (done.length > 0 && !(await onAdd(done))) return
          left -= group.length
          setPending(n => n - group.length)
        }
      } finally {
        if (left > 0) setPending(n => n - left)
        if (failed > 0) toast.error(t('bodyshop.photos.uploadFail', { count: failed }))
      }
    }).catch(err => logger.error('JobPhotos: batch failed', err))
  }

  return (
    <div>
      {(photos.length > 0 || pending > 0) && (
        <ul className="mb-3 grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">
          {photos.map((photo, i) => (
            <li key={photo.id} className="relative aspect-square overflow-hidden rounded-lg border border-[#d5dfda] bg-[#e8eeeb] dark:border-gray-700 dark:bg-gray-800">
              <button
                type="button"
                onClick={() => setViewing(i)}
                aria-label={t('bodyshop.photos.open', { n: i + 1 })}
                className={`block h-full w-full ${FOCUS}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
              </button>
              {onRemove && (canRemove?.(photo) ?? true) && (
                <button
                  type="button"
                  onClick={() => onRemove(photo)}
                  aria-label={t('bodyshop.photos.remove', { n: i + 1 })}
                  className={`absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-red-600 ${FOCUS}`}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
          {Array.from({ length: pending }, (_, i) => (
            <li key={`pending-${i}`} className="flex aspect-square items-center justify-center rounded-lg bg-[#e8eeeb] dark:bg-gray-800">
              <Loader2 className="h-5 w-5 animate-spin text-[#025940] dark:text-[#72A68E]" aria-label={t('bodyshop.photos.uploading')} />
            </li>
          ))}
        </ul>
      )}

      {onAdd && (
        <>
          <div className="flex gap-2">
            <button type="button" onClick={() => inputRef.current?.click()} disabled={!orgId || room === 0} className={`!h-11 flex-1 disabled:opacity-40 ${BTN_QUIET}`}>
              <ImagePlus className="h-4 w-4" aria-hidden />
              {t('bodyshop.photos.upload')}
            </button>
            <button type="button" onClick={() => setCameraShots(0)} disabled={!orgId || room === 0} className={`!h-11 flex-1 disabled:opacity-40 ${BTN_QUIET}`}>
              <Camera className="h-4 w-4" aria-hidden />
              {t('bodyshop.photos.camera')}
            </button>
          </div>
          {photos.length === 0 && pending === 0 && (
            <p className={`mt-2 text-[13px] ${MUTED}`}>{t('bodyshop.photos.hint', { max: MAX_JOB_PHOTOS })}</p>
          )}
          {/* No `capture`: that would open the phone's camera app. */}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            tabIndex={-1}
            aria-hidden
            className="hidden"
            onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; addAll(files) }}
          />
        </>
      )}

      {cameraShots !== null && (
        <InAppCamera
          taken={cameraShots}
          remaining={room}
          onPhoto={shot => { setCameraShots(n => (n ?? 0) + 1); addAll([shot]) }}
          onClose={() => setCameraShots(null)}
        />
      )}
      {viewing !== null && photos.length > 0 && (
        <PhotoViewer photos={photos} index={Math.min(viewing, photos.length - 1)} onIndex={setViewing} onClose={() => setViewing(null)} />
      )}
    </div>
  )
}

// ─── Full-screen viewer ───────────────────────────────────────────────────────
// Arrows, keyboard or a swipe change the photo. A tap enlarges it: pinch zoom is
// off across the app, and a diagram's small writing has to be readable.

export function PhotoViewer({ photos, index, onIndex, onClose }: {
  photos: JobPhoto[]
  index: number
  onIndex: (i: number) => void
  onClose: () => void
}) {
  const t = useT()
  const [zoomed, setZoomed] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const zoomAt = useRef({ x: 0.5, y: 0.5 })
  const touch = useRef<{ x: number; y: number } | null>(null)
  const photo = photos[index]
  const go = (step: number) => {
    if (photos.length < 2) return
    setZoomed(false)
    onIndex((index + step + photos.length) % photos.length)
  }

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    boxRef.current?.focus()
    return () => before?.focus?.()
  }, [])

  // Enlarge around the spot that was tapped.
  useEffect(() => {
    const el = scrollRef.current
    if (!zoomed || !el) return
    el.scrollLeft = zoomAt.current.x * el.scrollWidth - el.clientWidth / 2
    el.scrollTop = zoomAt.current.y * el.scrollHeight - el.clientHeight / 2
  }, [zoomed])

  const round = 'flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white'
  const caption = [
    photo.createdByName,
    new Date(photo.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
  ].filter(Boolean).join(', ')

  return createPortal(
    <div
      ref={boxRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={t('bodyshop.photos.open', { n: index + 1 })}
      className="fixed inset-0 z-[100000] bg-black/95 outline-none"
      onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation()
        if (e.key === 'Escape') onClose()
        if (e.key === 'ArrowLeft') go(-1)
        if (e.key === 'ArrowRight') go(1)
      }}
      onTouchStart={e => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }}
      onTouchEnd={e => {
        const start = touch.current
        touch.current = null
        if (!start || zoomed) return
        const dx = e.changedTouches[0].clientX - start.x
        const dy = e.changedTouches[0].clientY - start.y
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
      }}
    >
      <div ref={scrollRef} className="h-full w-full overflow-auto">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={photo.id}
          src={photo.url}
          alt={t('bodyshop.photos.open', { n: index + 1 })}
          onClick={e => {
            const r = e.currentTarget.getBoundingClientRect()
            zoomAt.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
            setZoomed(z => !z)
          }}
          className={`object-contain ${zoomed ? 'h-[250%] w-[250%] max-w-none cursor-zoom-out' : 'h-full w-full cursor-zoom-in'}`}
        />
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-3 bg-gradient-to-b from-black/60 to-transparent px-4 pb-6 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
        <p className="min-w-0 truncate text-sm">{photos.length > 1 && <span className="mr-3 font-semibold tabular-nums">{index + 1} / {photos.length}</span>}<span className="text-white/80">{caption}</span></p>
        <button type="button" onClick={onClose} aria-label={t('bodyshop.common.close')} className={`pointer-events-auto flex-shrink-0 ${round}`}><X className="h-5 w-5" /></button>
      </div>
      {photos.length > 1 && !zoomed && (
        <>
          <button type="button" onClick={() => go(-1)} aria-label={t('bodyshop.photos.prev')} className={`absolute left-3 top-1/2 -translate-y-1/2 ${round}`}><ChevronLeft className="h-6 w-6" /></button>
          <button type="button" onClick={() => go(1)} aria-label={t('bodyshop.photos.next')} className={`absolute right-3 top-1/2 -translate-y-1/2 ${round}`}><ChevronRight className="h-6 w-6" /></button>
        </>
      )}
    </div>,
    document.body,
  )
}
