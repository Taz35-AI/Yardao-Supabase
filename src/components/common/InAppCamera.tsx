// src/components/common/InAppCamera.tsx
// Full-screen camera that runs inside the page (getUserMedia). The phone's own
// camera app must not be used for this: it sends Yardao to the background and
// Android can then reload the page, losing whatever was being filled in.
// Stays open after each shot so several photos can be taken in a row.
'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, X } from 'lucide-react'
import { useT } from '@/lib/i18n'

export function InAppCamera({ onPhoto, onClose, taken, remaining }: {
  /** Called with a JPEG data URL for every shot. */
  onPhoto: (dataUrl: string) => void
  onClose: () => void
  taken: number
  remaining: number
}) {
  const t = useT()
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [flash, setFlash] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    let cancelled = false
    let stream: MediaStream | null = null
    if (!navigator.mediaDevices?.getUserMedia) { setFailed(true); return }
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1440 } },
      audio: false,
    }).then(s => {
      if (cancelled) { s.getTracks().forEach(track => track.stop()); return }
      stream = s
      if (videoRef.current) videoRef.current.srcObject = s
    }).catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true; stream?.getTracks().forEach(track => track.stop()) }
  }, [])

  // Browsers can report a tiny placeholder picture before the first real one.
  const checkPicture = () => setReady((videoRef.current?.videoWidth ?? 0) > 16)

  const snap = () => {
    const video = videoRef.current
    if (!video || !ready || remaining <= 0) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')!.drawImage(video, 0, 0)
    onPhoto(canvas.toDataURL('image/jpeg', 0.9))
    setFlash(true)
    setTimeout(() => setFlash(false), 120)
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t('bodyshop.photos.camera')} className="fixed inset-0 z-[100000] bg-black" onClick={e => e.stopPropagation()}>
      {failed ? (
        <div className="flex h-full flex-col items-center justify-center gap-5 p-8 text-center text-white">
          <p className="max-w-sm text-base">{t('bodyshop.photos.cameraFail')}</p>
          <button type="button" onClick={onClose} className="h-11 rounded-xl bg-white px-6 text-sm font-semibold text-black">{t('bodyshop.common.close')}</button>
        </div>
      ) : (
        <>
          <video ref={videoRef} autoPlay playsInline muted onPlaying={checkPicture} onResize={checkPicture} className="h-full w-full object-contain" />
          {!ready && <Loader2 className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 animate-spin text-white/70" />}
          {flash && <div className="pointer-events-none absolute inset-0 bg-white/60" />}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('bodyshop.common.close')}
            className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="absolute inset-x-0 bottom-0 grid grid-cols-3 items-center bg-gradient-to-t from-black/70 to-transparent px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8">
            <span className="text-sm font-medium tabular-nums text-white">
              {remaining > 0 ? (taken > 0 ? t('bodyshop.photos.taken', { count: taken }) : '') : t('bodyshop.photos.full')}
            </span>
            <button
              type="button"
              onClick={snap}
              disabled={!ready || remaining <= 0}
              aria-label={t('bodyshop.photos.takePhoto')}
              className="h-[72px] w-[72px] justify-self-center rounded-full border-[5px] border-white/40 bg-white bg-clip-padding transition-transform active:scale-90 disabled:opacity-40"
            />
            <button type="button" onClick={onClose} className="h-11 justify-self-end rounded-xl bg-white/15 px-5 text-sm font-semibold text-white">
              {t('bodyshop.photos.done')}
            </button>
          </div>
        </>
      )}
    </div>,
    document.body,
  )
}
