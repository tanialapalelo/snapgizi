import { cropSquare, cropThumbnail, defaultCrop, dragCrop, isDefaultCrop, zoomCrop } from './thumbCrop'

describe('cropSquare', () => {
  it('defaults to the largest centred square', () => {
    expect(cropSquare(1600, 1200, defaultCrop)).toEqual({ sx: 200, sy: 0, side: 1200 })
  })
  it('zoom 2 halves the side around the centre', () => {
    expect(cropSquare(1600, 1200, { zoom: 2, cx: 0.5, cy: 0.5 })).toEqual({ sx: 500, sy: 300, side: 600 })
  })
  it('keeps the square inside the photo', () => {
    expect(cropSquare(1600, 1200, { zoom: 2, cx: 0, cy: 1 })).toEqual({ sx: 0, sy: 600, side: 600 })
  })
})

describe('dragCrop', () => {
  it('dragging right shows more of the left: the square moves left in the photo', () => {
    // frame 200 px shows a 600 px square at zoom 2 (3 photo px per screen px)
    const c = dragCrop(1600, 1200, { zoom: 2, cx: 0.5, cy: 0.5 }, 50, 0, 200)
    expect(cropSquare(1600, 1200, c)).toEqual({ sx: 350, sy: 300, side: 600 })
  })
  it('stops at the photo edge and remembers where it stopped', () => {
    const c = dragCrop(1600, 1200, { zoom: 2, cx: 0.5, cy: 0.5 }, 5000, 0, 200)
    expect(cropSquare(1600, 1200, c).sx).toBe(0)
    const back = dragCrop(1600, 1200, c, -10, 0, 200)
    expect(cropSquare(1600, 1200, back).sx).toBe(30)
  })
})

describe('zoomCrop', () => {
  it('clamps zoom between 1 and 4', () => {
    expect(zoomCrop(1600, 1200, defaultCrop, 9).zoom).toBe(4)
    expect(zoomCrop(1600, 1200, defaultCrop, 0.2).zoom).toBe(1)
  })
  it('keeps an edge crop inside the photo when zooming out', () => {
    const edge = dragCrop(1600, 1200, { zoom: 4, cx: 0.5, cy: 0.5 }, 99999, 99999, 200)
    const out = zoomCrop(1600, 1200, edge, 1)
    expect(cropSquare(1600, 1200, out)).toEqual({ sx: 0, sy: 0, side: 1200 })
  })
})

it('knows the default crop', () => {
  expect(isDefaultCrop(defaultCrop)).toBe(true)
  expect(isDefaultCrop({ ...defaultCrop, zoom: 1.5 })).toBe(false)
})

describe('cropThumbnail', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('cuts the chosen square into a 480 px JPEG at quality 0.78', async () => {
    const drawImage = vi.fn()
    const bitmap = { width: 1600, height: 1200, close: vi.fn() }
    vi.stubGlobal('fetch', vi.fn(async () => new Response('photo')))
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as null)
    const toBlob = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((done) => done({ arrayBuffer: async () => new TextEncoder().encode('cut').buffer } as unknown as Blob))

    expect(await cropThumbnail('blob:photo', { zoom: 2, cx: 0.5, cy: 0.5 })).toBe('Y3V0')

    expect(drawImage).toHaveBeenCalledWith(bitmap, 500, 300, 600, 600, 0, 0, 480, 480)
    const canvas = toBlob.mock.contexts[0] as HTMLCanvasElement
    expect([canvas.width, canvas.height]).toEqual([480, 480])
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.78)
  })
})
