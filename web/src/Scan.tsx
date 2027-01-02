import { Camera, Images, X } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { AddMeal } from './AddMeal'
import { ApiError, scanPhotos, type Origin } from './api'
import { CheckMeal } from './CheckMeal'
import { OriginTiles } from './OriginChips'
import { BackHead } from './PageHead'
import { resizePhoto } from './photo'
import type { ScanReply } from './scanReply'
import { useBack } from './useBack'

type Props = {
  /** called with the day the meal was added to, when that is not today */
  onSaved: (date?: string) => void
  onCancel: () => void
  today?: { eaten: number; target: number }
  /** today's local date */
  todayDate: string
  /** the day (YYYY-MM-DD) the meal starts on (default: today) */
  date?: string
}

const MAX_PHOTOS = 3
const NOTE_MAX = 200

// Phones keep their own camera app; only a mouse-driven device gets the live view.
function canUseWebcam(): boolean {
  if (typeof window.matchMedia !== 'function' || !navigator.mediaDevices?.getUserMedia) return false
  return !window.matchMedia('(pointer: coarse)').matches
}

type Photo = { blob: Blob; url: string }

type Stage =
  | { kind: 'pick' }
  | { kind: 'reading' }
  | { kind: 'check'; reply: ScanReply; origins: Origin[] }
  // The scan failed or found no food: a manual entry card never blocks the user.
  | { kind: 'manual'; why: string; /** trying the same photos again can help */ again: boolean }

// Scan: snap up to three photos (a pack's front and its label, say), then
// Analyze sends them in one call. Photos live in this component's memory only.
export function Scan({ onSaved, onCancel, today, todayDate, date }: Props) {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [stage, setStage] = useState<Stage>({ kind: 'pick' })
  const [error, setError] = useState('')
  const [origin, setOrigin] = useState<Origin[]>([])
  const [note, setNote] = useState('')
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const [live, setLive] = useState<MediaStream | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const urls = useRef<string[]>([])
  const noteBox = useRef<HTMLTextAreaElement>(null)

  // Free the preview URLs when the screen closes.
  useEffect(() => {
    const held = urls.current
    return () => held.forEach((u) => URL.revokeObjectURL(u))
  }, [])

  // Frames stay in memory; the camera is released when the stream is dropped or the screen closes.
  useEffect(() => {
    if (!live) return
    const el = video.current
    if (el) {
      el.srcObject = live
      void el.play().catch(() => undefined)
    }
    return () => live.getTracks().forEach((t) => t.stop())
  }, [live])

  // Grow with the text so the whole note stays visible, also when the box comes
  // back after Check meal or the live camera.
  useEffect(() => {
    const box = noteBox.current
    if (!box) return
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight}px`
  }, [note, photos.length, stage.kind, live])

  async function takePhoto() {
    if (!canUseWebcam()) {
      camera.current?.click()
      return
    }
    setError('')
    try {
      setLive(await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }))
    } catch {
      setError('Camera not available. Choose a photo from your gallery instead')
    }
  }

  async function capture() {
    const el = video.current
    if (!el) return
    const canvas = document.createElement('canvas')
    canvas.width = el.videoWidth || 1280
    canvas.height = el.videoHeight || 720
    const ctx = canvas.getContext('2d')
    setLive(null)
    if (!ctx) {
      setError('That photo could not be read. Try another one')
      return
    }
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height)
    const frame = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
    if (!frame) {
      setError('That photo could not be read. Try another one')
      return
    }
    await addFiles([frame])
  }

  function picked(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    return addFiles(files)
  }

  async function addFiles(files: Blob[]) {
    setError('')
    const room = MAX_PHOTOS - photos.length
    if (files.length > room) setError('A meal can have 3 photos at most')
    try {
      const resized = await Promise.all(files.slice(0, room).map((f) => resizePhoto(f)))
      const added = resized.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))
      urls.current.push(...added.map((p) => p.url))
      setPhotos((p) => [...p, ...added].slice(0, MAX_PHOTOS))
    } catch {
      setError('That photo could not be read. Try another one')
    }
  }

  // `skip` sends the photos alone, whatever the sheet holds.
  async function analyze(skip = false) {
    const sent = skip ? { origins: [], note: '' } : { origins: origin, note: note.trim() }
    if (skip) {
      setOrigin([])
      setNote('')
    }
    setStage({ kind: 'reading' })
    try {
      const reply = await scanPhotos(
        photos.map((p) => p.blob),
        { origins: sent.origins, note: sent.note },
      )
      if (reply.items.length === 0) {
        setStage({ kind: 'manual', why: reply.note || 'No food found in the photos. Add the meal by hand', again: true })
        return
      }
      setStage({ kind: 'check', reply, origins: sent.origins })
    } catch (err) {
      setStage({ kind: 'manual', why: err instanceof ApiError ? err.message : 'The server is not reachable. Add the meal by hand', again: !(err instanceof ApiError && ['scan_limit', 'scan_unavailable'].includes(err.code)) })
    }
  }

  // The photos, origins and note are still here, so nothing has to be taken again.
  const toPhotos = () => setStage({ kind: 'pick' })
  useBack(stage.kind === 'check' || stage.kind === 'manual', toPhotos)
  useBack(live !== null, () => setLive(null))

  if (stage.kind === 'check') {
    return <CheckMeal todayDate={todayDate} date={date} reply={stage.reply} photoUrl={photos[0]?.url} today={today} origins={stage.origins} onSaved={onSaved} onBack={toPhotos} />
  }
  if (stage.kind === 'manual') {
    return (
      <main className="shell">
        <header className="page-head">
          <h1>Add meal</h1>
        </header>
        <p role="alert" className="alert">
          {stage.why}
        </p>
        {stage.again && (
          <button type="button" className="dashed scan-again" onClick={toPhotos}>
            Back to the photos
            <Images size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
        )}
        <AddMeal today={todayDate} date={date} onSaved={onSaved} onCancel={onCancel} />
      </main>
    )
  }
  const reading = stage.kind === 'reading'
  const full = photos.length >= MAX_PHOTOS
  return (
    <main className="shell scan">
      <BackHead title="Scan" back="Today" onBack={onCancel} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Meal photo from camera" onChange={(e) => void picked(e)} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden aria-label="Meal photo from gallery" onChange={(e) => void picked(e)} />
      <div className="viewfinder">
        <span className="corner tl" />
        <span className="corner tr" />
        <span className="corner bl" />
        <span className="corner br" />
        {live && <video ref={video} className="scan-live" aria-label="Live camera view" autoPlay playsInline muted />}
        {photos.length === 0 && !live && <p className="scan-plate">Fit the whole plate inside the corners</p>}
        {photos.length > 0 && !live && (
          <ul className="scan-photos" aria-label="Photos" data-count={photos.length}>
            {photos.map((p, i) => (
              <li key={p.url}>
                <img src={p.url} alt={`Photo ${i + 1}`} />
              </li>
            ))}
          </ul>
        )}
        {reading && <span className="scan-line" aria-hidden="true" />}
      </div>
      <div className="scan-panel">
        {reading && (
          <p role="status" className="scan-reading">
            Reading your plate
          </p>
        )}
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        {!reading && (photos.length === 0 || live) && (
          <div className="scan-bar">
            {live ? (
              <button type="button" className="button-round" aria-label="Cancel" onClick={() => setLive(null)}>
                <X size={22} strokeWidth={1.5} aria-hidden="true" />
              </button>
            ) : (
              <button type="button" className="button-round" aria-label="Choose from gallery" onClick={() => gallery.current?.click()}>
                <Images size={22} strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
            <button type="button" className="shutter" aria-label={live ? 'Capture' : 'Take photo'} onClick={() => void (live ? capture() : takePhoto())}>
              <Camera size={26} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        )}
        {!reading && photos.length > 0 && !live && (
          <>
            <fieldset className="scan-context">
              <legend>
                Where is it from? <small>pick any</small>
              </legend>
              <OriginTiles value={origin} onChange={setOrigin} />
              <label className="field">
                <span className="visually-hidden">Note</span>
                <textarea
                  ref={noteBox}
                  rows={1}
                  value={note}
                  maxLength={NOTE_MAX}
                  placeholder="Add a note, e.g. only half the rice"
                  onChange={(e) => setNote(e.target.value.replace(/\s*\n\s*/g, ' ').slice(0, NOTE_MAX))}
                />
              </label>
              {note.length >= NOTE_MAX - 40 && (
                <small className="scan-counter" aria-live="polite">
                  {note.length} / {NOTE_MAX}
                </small>
              )}
            </fieldset>
            <div className="scan-bar scan-send">
              {!full && (
                <button type="button" className="button-round" aria-label="Choose from gallery" onClick={() => gallery.current?.click()}>
                  <Images size={22} strokeWidth={1.5} aria-hidden="true" />
                </button>
              )}
              <button type="button" className="button-primary scan-analyze" onClick={() => void analyze()}>
                Analyze
              </button>
              {!full && (
                <button type="button" className="button-round" aria-label="Add photo" onClick={() => void takePhoto()}>
                  <Camera size={22} strokeWidth={1.5} aria-hidden="true" />
                </button>
              )}
            </div>
            {full && <p className="scan-full">3 of 3 photos</p>}
            <button type="button" className="button-text" onClick={() => void analyze(true)}>
              Skip, just analyze
            </button>
          </>
        )}
      </div>
    </main>
  )
}
