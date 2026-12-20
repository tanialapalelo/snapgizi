// Photos are shrunk in the browser before they are sent: about 1600 px on the
// long side, JPEG. Phones shoot 12 MP and more, and the AI does not need it.

const LONG_SIDE = 1600
const QUALITY = 0.85

/** The size a photo is scaled to: long side at most `limit`, never scaled up. */
export function fitWithin(width: number, height: number, limit: number): { width: number; height: number } {
  const long = Math.max(width, height)
  if (long <= limit) return { width, height }
  const scale = limit / long
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Resizes a photo file to a JPEG, with the camera's rotation applied. */
export async function resizePhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const { width, height } = fitWithin(bitmap.width, bitmap.height, LONG_SIDE)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas is not available')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('could not encode the photo'))), 'image/jpeg', QUALITY)
  })
}
