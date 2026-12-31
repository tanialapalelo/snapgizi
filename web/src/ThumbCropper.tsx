import { useRef, useState } from 'react'
import { cropSquare, defaultCrop, dragCrop, isDefaultCrop, MAX_ZOOM, zoomCrop, type Crop } from './thumbCrop'

const FRAME = 160 // px; matches .thumb-crop in index.css

type Props = { photoUrl: string; crop: Crop; onChange: (c: Crop) => void }

// A square window on the photo: drag to move, pinch or use the slider to zoom.
// What it shows is what the thumbnail will be.
export function ThumbCrop({ photoUrl, crop, onChange }: Props) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  function onMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId)
    if (!prev || !size) return
    const others = [...pointers.current.entries()].filter(([id]) => id !== e.pointerId)
    const next = { x: e.clientX, y: e.clientY }
    const [other] = others
    if (other) {
      const before = Math.hypot(prev.x - other[1].x, prev.y - other[1].y)
      const after = Math.hypot(next.x - other[1].x, next.y - other[1].y)
      if (before > 0) onChange(zoomCrop(size.w, size.h, crop, crop.zoom * (after / before)))
    } else {
      onChange(dragCrop(size.w, size.h, crop, next.x - prev.x, next.y - prev.y, FRAME))
    }
    pointers.current.set(e.pointerId, next)
  }

  const view = size ? cropSquare(size.w, size.h, crop) : null
  const k = view ? FRAME / view.side : 1
  return (
    <div className="thumb-crop-block">
      <div
        className="thumb-crop"
        role="group"
        aria-label="Thumbnail crop"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId)
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        }}
        onPointerMove={onMove}
        onPointerUp={(e) => pointers.current.delete(e.pointerId)}
        onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
      >
        <img
          src={photoUrl}
          alt="Thumbnail preview"
          draggable={false}
          onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          style={
            view && size
              ? { width: size.w * k, height: size.h * k, transform: `translate(${-view.sx * k}px, ${-view.sy * k}px)` }
              : undefined
          }
        />
      </div>
      <div className="thumb-crop-controls">
        <label>
          Zoom
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.05}
            value={crop.zoom}
            disabled={!size}
            onChange={(e) => size && onChange(zoomCrop(size.w, size.h, crop, Number(e.target.value)))}
          />
        </label>
        <button type="button" className="chip thumb-reset" disabled={isDefaultCrop(crop)} onClick={() => onChange(defaultCrop)}>
          Reset
        </button>
      </div>
    </div>
  )
}
