import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Scan } from './Scan'

vi.mock('./photo', () => ({ resizePhoto: vi.fn((f: Blob) => Promise.resolve(f)) }))

// The recorded label reading (testdata/ai-fixtures/two-photos-readable-label.json), shortened.
const reply = {
  items: [{ name: 'Fitbar Choco Delight', portion: '1 bar (20 g)', kcal: 90, protein_g: 2, carbs_g: 15, fat_g: 3.5, uncertain: false }],
  questions: [
    {
      text: 'How many bars did you eat?',
      options: [
        { label: '1 bar (20 g)', adjustments: [] },
        { label: '2 bars', adjustments: [{ item_index: 0, kcal_delta: 90, protein_g_delta: 2, carbs_g_delta: 15, fat_g_delta: 3.5 }] },
      ],
    },
  ],
  note: '',
  thumbnail: 'dGh1bWI=',
}

let blobs = 0
const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' })

function mockFetch(handler: (path: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn((path: string, init?: RequestInit) => Promise.resolve(handler(path, init)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('Scan', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:photo-${++blobs}`, revokeObjectURL: () => undefined }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('offers the camera and the gallery, and the gallery input has no capture', () => {
    render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
    expect(screen.getByRole('button', { name: 'Take photo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Choose from gallery' })).toBeInTheDocument()
    expect(screen.getByLabelText('Meal photo from camera')).toHaveAttribute('capture', 'environment')
    expect(screen.getByLabelText('Meal photo from gallery')).not.toHaveAttribute('capture')
  })

  it('takes up to three photos and refuses a fourth', async () => {
    mockFetch(() => new Response(null, { status: 500 }))
    render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
    const input = screen.getByLabelText('Meal photo from camera')

    await userEvent.upload(input, jpeg('front.jpg'))
    await userEvent.upload(input, jpeg('label.jpg'))
    await userEvent.upload(input, jpeg('plate.jpg'))
    expect(screen.getAllByRole('img')).toHaveLength(3)
    expect(screen.queryByRole('button', { name: 'Add photo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Choose from gallery' })).not.toBeInTheDocument()
    expect(screen.getByText('3 of 3 photos')).toBeInTheDocument()

    await userEvent.upload(input, jpeg('fourth.jpg'))
    expect(screen.getAllByRole('img')).toHaveLength(3)
  })

  it('sends every photo in one call, then answers update the totals and Save posts the items', async () => {
    const fetchMock = mockFetch((path) =>
      path === '/api/scan' ? Response.json(reply) : Response.json({ id: 'x' }, { status: 201 }),
    )
    const onSaved = vi.fn()
    render(<Scan todayDate="2026-12-19" onSaved={onSaved} onCancel={() => undefined} />)
    const input = screen.getByLabelText('Meal photo from camera')
    await userEvent.upload(input, jpeg('front.jpg'))
    await userEvent.upload(input, jpeg('label.jpg'))
    await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    const scans = fetchMock.mock.calls.filter(([p]) => p === '/api/scan')
    expect(scans).toHaveLength(1)
    expect((scans[0]?.[1]?.body as FormData).getAll('photos')).toHaveLength(2)

    expect(await screen.findByRole('heading', { name: 'Check meal' })).toBeInTheDocument()
    const total = screen.getByRole('region', { name: 'Result' })
    expect(total).toHaveTextContent(/^90 kcal1 item/)
    await userEvent.click(screen.getByRole('button', { name: '2 bars' }))
    expect(total).toHaveTextContent(/^180 kcal1 item/)
    expect(total).toHaveTextContent('Protein4g')

    await userEvent.click(screen.getByRole('button', { name: /^Add to .* · 180 kcal$/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const save = fetchMock.mock.calls.find(([p]) => p === '/api/meals')
    const body = JSON.parse(String(save?.[1]?.body)) as { items: { kcal: number }[]; thumbnail: string; slot: string }
    expect(body.items[0]?.kcal).toBe(180)
    expect(body.thumbnail).toBe('dGh1bWI=')
    expect(['breakfast', 'lunch', 'dinner', 'snack']).toContain(body.slot)
  })

  it('announces "Reading your plate" over the photo while the AI reads', async () => {
    let answer: (r: Response) => void = () => undefined
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))))
    render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
    await userEvent.upload(screen.getByLabelText('Meal photo from camera'), jpeg('a.jpg'))
    await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))
    expect(screen.getByRole('status')).toHaveTextContent('Reading your plate')
    expect(screen.getByRole('img', { name: 'Photo 1' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Analyze' })).not.toBeInTheDocument()
    answer(Response.json(reply))
    expect(await screen.findByRole('heading', { name: 'Check meal' })).toBeInTheDocument()
  })

  it('closing Check meal returns to Scan with the photos, the origins and the note still there', async () => {
    mockFetch(() => Response.json(reply))
    render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
    const input = screen.getByLabelText('Meal photo from camera')
    await userEvent.upload(input, jpeg('a.jpg'))
    await userEvent.upload(input, jpeg('b.jpg'))
    await userEvent.click(screen.getByRole('button', { name: 'Restaurant' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Note' }), 'half')
    await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Close' }))
    expect(screen.getByRole('heading', { name: 'Scan' })).toBeInTheDocument()
    expect(screen.getAllByRole('img')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Restaurant' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('half')
  })

  it('every icon-only button has a name', async () => {
    const onCancel = vi.fn()
    render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={onCancel} />)
    await userEvent.upload(screen.getByLabelText('Meal photo from camera'), jpeg('a.jpg'))
    for (const b of screen.getAllByRole('button')) expect(b).toHaveAccessibleName()
    expect(screen.getByRole('button', { name: 'Add photo' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back to Today' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('shows the manual entry card when the scan fails', async () => {
    mockFetch(() => Response.json({ error: 'scan_failed', message: 'The photos could not be read. Add the meal manually.' }, { status: 502 }))
    render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
    await userEvent.upload(screen.getByLabelText('Meal photo from camera'), jpeg('a.jpg'))
    await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Add the meal manually')
    expect(within(document.body).getByLabelText('Meal')).toBeInTheDocument()

    // the photo is not lost: back to it, ready to analyze again
    await userEvent.click(screen.getByRole('button', { name: 'Back to the photos' }))
    expect(screen.getByRole('img', { name: 'Photo 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Analyze' })).toBeInTheDocument()
  })

  it('offers no second try when the day is used up', async () => {
    mockFetch(() => Response.json({ error: 'scan_limit', message: 'Used up' }, { status: 429 }))
    render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
    await userEvent.upload(screen.getByLabelText('Meal photo from camera'), jpeg('a.jpg'))
    await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Used up')
    expect(screen.queryByRole('button', { name: 'Back to the photos' })).not.toBeInTheDocument()
  })

  it('marks uncertain items as estimates', async () => {
    mockFetch(() => Response.json({ ...reply, items: [{ ...reply.items[0], uncertain: true }] }))
    render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
    await userEvent.upload(screen.getByLabelText('Meal photo from camera'), jpeg('a.jpg'))
    await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))
    expect(await screen.findByText('estimate')).toBeInTheDocument()
  })
  describe('the computer webcam', () => {
    const stopped = vi.fn()
    const track = { stop: stopped }
    const stream = { getTracks: () => [track] }

    function setPointer(coarse: boolean) {
      window.matchMedia = ((query: string) => ({
        matches: query.includes('pointer: coarse') ? coarse : query.includes('prefers-reduced-motion'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia
    }
    function fakeCamera(getUserMedia: () => Promise<unknown>) {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(getUserMedia) } })
      HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve())
      HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never
      HTMLCanvasElement.prototype.toBlob = ((cb: BlobCallback) => cb(new Blob(['frame'], { type: 'image/jpeg' }))) as never
    }
    const originalMatchMedia = window.matchMedia
    beforeEach(() => stopped.mockClear())
    afterEach(() => {
      window.matchMedia = originalMatchMedia
      // @ts-expect-error restore jsdom, which has no mediaDevices
      delete navigator.mediaDevices
    })

    it('shows a live view on a mouse device, and capturing adds a photo and stops the camera', async () => {
      setPointer(false)
      fakeCamera(() => Promise.resolve(stream))
      render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
      await userEvent.click(screen.getByRole('button', { name: 'Take photo' }))
      expect(await screen.findByLabelText('Live camera view')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Capture' }))
      expect(await screen.findByRole('img', { name: 'Photo 1' })).toBeInTheDocument()
      expect(screen.queryByLabelText('Live camera view')).not.toBeInTheDocument()
      expect(stopped).toHaveBeenCalled()
    })

    it('shows the whole note again after the live view closes', async () => {
      setPointer(false)
      fakeCamera(() => Promise.resolve(stream))
      vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockReturnValue(136)
      render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
      await userEvent.upload(screen.getByLabelText('Meal photo from gallery'), new File(['a'], 'a.jpg', { type: 'image/jpeg' }))
      await userEvent.type(await screen.findByRole('textbox'), 'half the rice')
      await userEvent.click(screen.getByRole('button', { name: /^(Take|Add).*photo/i }))
      await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
      expect(await screen.findByRole('textbox')).toHaveStyle({ height: '136px' })
    })

    it('Cancel closes the live view, stops the camera and adds no photo', async () => {
      setPointer(false)
      fakeCamera(() => Promise.resolve(stream))
      render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
      await userEvent.click(screen.getByRole('button', { name: 'Take photo' }))
      await screen.findByLabelText('Live camera view')
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByLabelText('Live camera view')).not.toBeInTheDocument()
      expect(stopped).toHaveBeenCalled()
      expect(screen.queryByRole('img')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Take photo' })).toBeInTheDocument()
    })

    it('stops the camera when leaving Scan', async () => {
      setPointer(false)
      fakeCamera(() => Promise.resolve(stream))
      const { unmount } = render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
      await userEvent.click(screen.getByRole('button', { name: 'Take photo' }))
      await screen.findByLabelText('Live camera view')
      unmount()
      expect(stopped).toHaveBeenCalled()
    })

    it('shows a plain message when the camera is refused, and the gallery still works', async () => {
      setPointer(false)
      fakeCamera(() => Promise.reject(new Error('denied')))
      render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
      await userEvent.click(screen.getByRole('button', { name: 'Take photo' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Camera not available')
      await userEvent.upload(screen.getByLabelText('Meal photo from gallery'), jpeg('a.jpg'))
      expect(screen.getByRole('img', { name: 'Photo 1' })).toBeInTheDocument()
    })

    it('leaves touch devices on the file input', async () => {
      setPointer(true)
      fakeCamera(() => Promise.resolve(stream))
      render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
      await userEvent.click(screen.getByRole('button', { name: 'Take photo' }))
      expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled()
      expect(screen.queryByLabelText('Live camera view')).not.toBeInTheDocument()
    })
  })

  describe('the "Where is it from?" step', () => {
    async function withPhoto() {
      const fetchMock = mockFetch((path) => (path === '/api/scan' ? Response.json(reply) : Response.json({ id: 'x' }, { status: 201 })))
      render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
      await userEvent.upload(screen.getByLabelText('Meal photo from camera'), jpeg('a.jpg'))
      return fetchMock
    }
    const sentForm = (fetchMock: ReturnType<typeof mockFetch>) =>
      fetchMock.mock.calls.find(([p]) => p === '/api/scan')?.[1]?.body as FormData

    it('shows only once a photo is chosen', async () => {
      render(<Scan todayDate="2026-12-19" onSaved={() => undefined} onCancel={() => undefined} />)
      expect(screen.queryByText('Where is it from?')).not.toBeInTheDocument()
      await userEvent.upload(screen.getByLabelText('Meal photo from camera'), jpeg('a.jpg'))
      expect(screen.getByText('Where is it from?')).toBeInTheDocument()
    })

    it('sends every chosen origin and the note with the photos', async () => {
      const fetchMock = await withPhoto()
      await userEvent.click(screen.getByRole('button', { name: 'Restaurant' }))
      await userEvent.click(screen.getByRole('button', { name: 'Home-cooked' }))
      await userEvent.type(screen.getByPlaceholderText('Add a note, e.g. only half the rice'), 'only half the rice')
      await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))
      await screen.findByRole('heading', { name: 'Check meal' })
      const form = sentForm(fetchMock)
      expect(form.getAll('origins')).toEqual(['home_cooked', 'restaurant'])
      expect(form.get('note')).toBe('only half the rice')
      expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent('Restaurant')
      expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent('Home-cooked')
    })

    it('sends neither field for an untouched sheet', async () => {
      const fetchMock = await withPhoto()
      await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))
      await screen.findByRole('heading', { name: 'Check meal' })
      expect(sentForm(fetchMock).has('origins')).toBe(false)
      expect(sentForm(fetchMock).has('note')).toBe(false)
    })

    it('Skip, just analyze sends neither field even when they are filled in', async () => {
      const fetchMock = await withPhoto()
      await userEvent.click(screen.getByRole('button', { name: 'Packaged' }))
      await userEvent.type(screen.getByPlaceholderText('Add a note, e.g. only half the rice'), 'x')
      await userEvent.click(screen.getByRole('button', { name: 'Skip, just analyze' }))
      await screen.findByRole('heading', { name: 'Check meal' })
      expect(sentForm(fetchMock).has('origins')).toBe(false)
      expect(sentForm(fetchMock).has('note')).toBe(false)
    })

    it('tiles toggle independently and tapping a chosen one again clears it', async () => {
      const fetchMock = await withPhoto()
      const chip = screen.getByRole('button', { name: 'Home-cooked' })
      await userEvent.click(chip)
      expect(chip).toHaveAttribute('aria-pressed', 'true')
      await userEvent.click(screen.getByRole('button', { name: 'Packaged' }))
      expect(chip).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: 'Packaged' })).toHaveAttribute('aria-pressed', 'true')
      await userEvent.click(chip)
      expect(chip).toHaveAttribute('aria-pressed', 'false')
      await userEvent.click(screen.getByRole('button', { name: 'Packaged' }))
      expect(screen.getByRole('button', { name: 'Packaged' })).toHaveAttribute('aria-pressed', 'false')
      await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))
      await screen.findByRole('heading', { name: 'Check meal' })
      expect(sentForm(fetchMock).has('origins')).toBe(false)
    })

    it('is a box that grows with the text and keeps the note on one line', async () => {
      await withPhoto()
      const note = screen.getByPlaceholderText('Add a note, e.g. only half the rice')
      expect(note.tagName).toBe('TEXTAREA')
      await userEvent.type(note, 'half{Enter}rice')
      expect(note).toHaveValue('half rice')
    })

    it('blocks the 201st character and shows a quiet counter near the limit', async () => {
      await withPhoto()
      const note = screen.getByPlaceholderText('Add a note, e.g. only half the rice')
      expect(screen.queryByText(/\/ 200/)).not.toBeInTheDocument()
      await userEvent.click(note)
      await userEvent.paste('a'.repeat(250))
      expect(note).toHaveValue('a'.repeat(200))
      expect(screen.getByText('200 / 200')).toBeInTheDocument()
      await userEvent.type(note, 'b')
      expect(note).toHaveValue('a'.repeat(200))
    })
  })
})
