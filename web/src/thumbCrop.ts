// The square that becomes the meal's thumbnail. The crop happens in the browser,
// on the photo the user already holds in memory; the server then re-encodes
// whatever it gets, so no EXIF or GPS survives and the size stays at most 480 px.

/** Where the square sits: `cx`/`cy` are its centre as a share (0 to 1) of the photo, `zoom` 1 is the largest square. */
export type Crop = { zoom: number; cx: number; cy: number }

export const defaultCrop: Crop = { zoom: 1, cx: 0.5, cy: 0.5 }
export const MAX_ZOOM = 4
export const THUMB_PX = 480
const THUMB_QUALITY = 0.78

export function isDefaultCrop(c: Crop): boolean {
  return c.zoom === defaultCrop.zoom && c.cx === defaultCrop.cx && c.cy === defaultCrop.cy
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** The square to cut from a `width` x `height` photo: its top-left corner and side, in photo pixels, always inside the photo. */
export function cropSquare(width: number, height: number, crop: Crop): { sx: number; sy: number; side: number } {
  const side = Math.min(width, height) / clamp(crop.zoom, 1, MAX_ZOOM)
  return {
    side,
    sx: clamp(crop.cx * width - side / 2, 0, width - side),
    sy: clamp(crop.cy * height - side / 2, 0, height - side),
  }
}

/** The crop after dragging by (dx, dy) screen pixels in a frame `frame` px wide; the photo follows the finger. */
export function dragCrop(width: number, height: number, crop: Crop, dx: number, dy: number, frame: number): Crop {
  const { side } = cropSquare(width, height, crop)
  const k = side / frame // photo pixels per screen pixel
  return normalise(width, height, { ...crop, cx: crop.cx - (dx * k) / width, cy: crop.cy - (dy * k) / height })
}

/** The crop with a new zoom, keeping the centre and the square inside the photo. */
export function zoomCrop(width: number, height: number, crop: Crop, zoom: number): Crop {
  return normalise(width, height, { ...crop, zoom })
}

// Stores the position the square actually has, so the next drag starts from what is on screen.
function normalise(width: number, height: number, crop: Crop): Crop {
  const zoom = clamp(crop.zoom, 1, MAX_ZOOM)
  const { sx, sy, side } = cropSquare(width, height, { ...crop, zoom })
  return { zoom, cx: (sx + side / 2) / width, cy: (sy + side / 2) / height }
}

/** Cuts the square out of the photo and returns a 480 px JPEG as base64 (the form the API takes). */
export async function cropThumbnail(photoUrl: string, crop: Crop): Promise<string> {
  const bitmap = await createImageBitmap(await (await fetch(photoUrl)).blob(), { imageOrientation: 'from-image' })
  const { sx, sy, side } = cropSquare(bitmap.width, bitmap.height, crop)
  const canvas = document.createElement('canvas')
  canvas.width = THUMB_PX
  canvas.height = THUMB_PX
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas is not available')
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, THUMB_PX, THUMB_PX)
  bitmap.close()
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('could not encode the thumbnail'))), 'image/jpeg', THUMB_QUALITY)
  })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}
