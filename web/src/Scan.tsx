import { Camera, Images } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { AddMeal } from './AddMeal'
import { ApiError, scanPhotos, type Origin } from './api'
import { OriginChips } from './OriginChips'
import { CheckMeal } from './CheckMeal'
import { resizePhoto } from './photo'
import type { ScanReply } from './scanReply'

type Props = { onSaved: () => void; onCancel: () => void; today?: { eaten: number; target: number } }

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
  | { kind: 'manual'; why: string }

// Scan: snap up to three photos (a pack's front and its label, say), then
// Analyze sends them in one call. Photos live in this component's memory only.
export function Scan({ onSaved, onCancel, today }: Props) {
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

  // Grow with the text so the whole note stays visible.
  useEffect(() => {
    const box = noteBox.current
    if (!box) return
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight}px`
  }, [note, photos.length])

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
        setStage({ kind: 'manual', why: reply.note || 'No food found in the photos. Add the meal by hand' })
        return
      }
      setStage({ kind: 'check', reply, origins: sent.origins })
    } catch (err) {
      setStage({ kind: 'manual', why: err instanceof ApiError ? err.message : 'The server is not reachable. Add the meal by hand' })
    }
  }

  if (stage.kind === 'check') {
    return <CheckMeal reply={stage.reply} photoUrl={photos[0]?.url} today={today} origins={stage.origins} onSaved={onSaved} onBack={() => setStage({ kind: 'pick' })} />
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
        <AddMeal onSaved={onSaved} onCancel={onCancel} />
      </main>
    )
  }
  const reading = stage.kind === 'reading'
  return (
    <main className="shell scan">
      <header className="page-head">
        <button type="button" className="button-text" onClick={onCancel}>
          ← Today
        </button>
        <h1>Scan</h1>
      </header>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Meal photo from camera" onChange={(e) => void picked(e)} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden aria-label="Meal photo from gallery" onChange={(e) => void picked(e)} />
      {reading ? (
        <p role="status" className="scan-reading">
          Reading your plate
        </p>
      ) : (
        <>
          <div className="viewfinder">
            <span className="corner tl" />
            <span className="corner tr" />
            <span className="corner bl" />
            <span className="corner br" />
            {live && <video ref={video} className="scan-live" aria-label="Live camera view" autoPlay playsInline muted />}
            {photos.length === 0 && !live && <p>Fit the whole plate inside the corners</p>}
            <ul className="scan-photos" aria-label="Photos">
              {photos.map((p, i) => (
                <li key={p.url}>
                  <img src={p.url} alt={`Photo ${i + 1}`} />
                </li>
              ))}
            </ul>
          </div>
          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}
          {live && (
            <div className="scan-actions">
              <button type="button" className="shutter" onClick={() => void capture()}>
                <span className="shutter-disc">
                  <Camera size={32} strokeWidth={2} aria-hidden="true" />
                </span>
                Capture
              </button>
              <button type="button" className="scan-secondary" onClick={() => setLive(null)}>
                Cancel
              </button>
            </div>
          )}
          {photos.length === 0 && !live && (
            <div className="scan-actions">
              <button type="button" className="shutter" onClick={() => void takePhoto()}>
                <span className="shutter-disc">
                  <Camera size={32} strokeWidth={2} aria-hidden="true" />
                </span>
                Take photo
              </button>
              <button type="button" className="scan-secondary" onClick={() => gallery.current?.click()}>
                <Images size={18} strokeWidth={2} aria-hidden="true" />
                Choose from gallery
              </button>
            </div>
          )}
          {photos.length > 0 && !live && (
            <>
              {photos.length < MAX_PHOTOS ? (
                <div className="scan-actions scan-actions-row">
                  <button type="button" className="scan-secondary" onClick={() => void takePhoto()}>
                    <Camera size={18} strokeWidth={2} aria-hidden="true" />
                    Add photo
                  </button>
                  <button type="button" className="scan-secondary" onClick={() => gallery.current?.click()}>
                    <Images size={18} strokeWidth={2} aria-hidden="true" />
                    Choose from gallery
                  </button>
                </div>
              ) : (
                <p className="scan-full">3 of 3 photos</p>
              )}
              <fieldset className="scan-context">
                <legend>
                  Where is it from? <small>pick any</small>
                </legend>
                <OriginChips value={origin} onChange={setOrigin} bare />
                <label className="field">
                  <span className="visually-hidden">Note</span>
                  <textarea
                    ref={noteBox}
                    rows={3}
                    value={note}
                    maxLength={NOTE_MAX}
                    placeholder="e.g. only half the rice"
                    onChange={(e) => setNote(e.target.value.replace(/\s*\n\s*/g, ' ').slice(0, NOTE_MAX))}
                  />
                </label>
                {note.length >= NOTE_MAX - 40 && (
                  <small className="scan-counter" aria-live="polite">
                    {note.length} / {NOTE_MAX}
                  </small>
                )}
              </fieldset>
              <button type="button" className="button-primary scan-analyze" onClick={() => void analyze()}>
                Analyze
              </button>
              <button type="button" className="button-text" onClick={() => void analyze(true)}>
                Skip, just analyze
              </button>
            </>
          )}
        </>
      )}
    </main>
  )
}
