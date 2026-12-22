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
    render(<Scan onSaved={() => undefined} onCancel={() => undefined} />)
    expect(screen.getByRole('button', { name: 'Take photo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Choose from gallery' })).toBeInTheDocument()
    expect(screen.getByLabelText('Meal photo from camera')).toHaveAttribute('capture', 'environment')
    expect(screen.getByLabelText('Meal photo from gallery')).not.toHaveAttribute('capture')
  })

  it('takes up to three photos and refuses a fourth', async () => {
    mockFetch(() => new Response(null, { status: 500 }))
    render(<Scan onSaved={() => undefined} onCancel={() => undefined} />)
    const input = screen.getByLabelText('Meal photo from camera')

    await userEvent.upload(input, jpeg('front.jpg'))
    await userEvent.upload(input, jpeg('label.jpg'))
    await userEvent.upload(input, jpeg('plate.jpg'))
    expect(screen.getAllByRole('img')).toHaveLength(3)
    expect(screen.queryByRole('button', { name: 'Add photo' })).not.toBeInTheDocument()

    await userEvent.upload(input, jpeg('fourth.jpg'))
    expect(screen.getAllByRole('img')).toHaveLength(3)
  })

  it('sends every photo in one call, then answers update the totals and Save posts the items', async () => {
    const fetchMock = mockFetch((path) =>
      path === '/api/scan' ? Response.json(reply) : Response.json({ id: 'x' }, { status: 201 }),
    )
    const onSaved = vi.fn()
    render(<Scan onSaved={onSaved} onCancel={() => undefined} />)
    const input = screen.getByLabelText('Meal photo from camera')
    await userEvent.upload(input, jpeg('front.jpg'))
    await userEvent.upload(input, jpeg('label.jpg'))
    await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    const scans = fetchMock.mock.calls.filter(([p]) => p === '/api/scan')
    expect(scans).toHaveLength(1)
    expect((scans[0]?.[1]?.body as FormData).getAll('photos')).toHaveLength(2)

    expect(await screen.findByRole('heading', { name: 'Check meal' })).toBeInTheDocument()
    const total = screen.getByRole('region', { name: 'Result' })
    expect(total).toHaveTextContent('1 item · 90 kcal')
    await userEvent.click(screen.getByRole('button', { name: '2 bars' }))
    expect(total).toHaveTextContent('1 item · 180 kcal')
    expect(total).toHaveTextContent('Protein 4 g')

    await userEvent.click(screen.getByRole('button', { name: /^Add to .* · 180 kcal$/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const save = fetchMock.mock.calls.find(([p]) => p === '/api/meals')
    const body = JSON.parse(String(save?.[1]?.body)) as { items: { kcal: number }[]; thumbnail: string; slot: string }
    expect(body.items[0]?.kcal).toBe(180)
    expect(body.thumbnail).toBe('dGh1bWI=')
    expect(['breakfast', 'lunch', 'dinner', 'snack']).toContain(body.slot)
  })

  it('shows the manual entry card when the scan fails', async () => {
    mockFetch(() => Response.json({ error: 'scan_failed', message: 'The photos could not be read. Add the meal manually.' }, { status: 502 }))
    render(<Scan onSaved={() => undefined} onCancel={() => undefined} />)
    await userEvent.upload(screen.getByLabelText('Meal photo from camera'), jpeg('a.jpg'))
    await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Add the meal manually')
    expect(within(document.body).getByLabelText('Meal')).toBeInTheDocument()
  })

  it('marks uncertain items as estimates', async () => {
    mockFetch(() => Response.json({ ...reply, items: [{ ...reply.items[0], uncertain: true }] }))
    render(<Scan onSaved={() => undefined} onCancel={() => undefined} />)
    await userEvent.upload(screen.getByLabelText('Meal photo from camera'), jpeg('a.jpg'))
    await userEvent.click(screen.getByRole('button', { name: 'Analyze' }))
    expect(await screen.findByText('estimate')).toBeInTheDocument()
  })
})
