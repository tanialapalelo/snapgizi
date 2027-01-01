import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CheckMeal } from './CheckMeal'
import type { ScanReply } from './scanReply'
import * as thumbCrop from './thumbCrop'

const item = (name: string, kcal: number, uncertain = false) => ({ name, portion: '1 portion', kcal, protein_g: 10, carbs_g: 20, fat_g: 5, uncertain })
const reply: ScanReply = {
  items: [item('Rice', 200), item('Chicken', 250, true), item('Tempeh', 100)],
  questions: [],
  note: '',
  thumbnail: 'dGh1bWI=',
}

function mockSave() {
  const fetchMock = vi.fn(() => Promise.resolve(Response.json({ id: 'x' }, { status: 201 })))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const props = { reply, photoUrl: 'blob:photo-1', today: { eaten: 1000, target: 1410 }, todayDate: '2026-12-19', onSaved: () => undefined, onBack: () => undefined }

describe('CheckMeal', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('saves the scan thumbnail untouched, and a re-cut one after zooming; Reset goes back', async () => {
    const fetchMock = mockSave()
    const cut = vi.spyOn(thumbCrop, 'cropThumbnail').mockResolvedValue('Y3V0')
    const sent = () => (JSON.parse(String((fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit])[1].body)) as { thumbnail: string }).thumbnail

    const { unmount } = render(<CheckMeal {...props} />)
    await userEvent.click(screen.getByRole('button', { name: /^Add to / }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(sent()).toBe('dGh1bWI=')
    expect(cut).not.toHaveBeenCalled()
    unmount()

    render(<CheckMeal {...props} />)
    const preview = screen.getByRole('img', { name: 'Thumbnail preview' })
    Object.defineProperty(preview, 'naturalWidth', { value: 1600 })
    Object.defineProperty(preview, 'naturalHeight', { value: 1200 })
    fireEvent.load(preview)
    fireEvent.change(screen.getByRole('slider', { name: 'Zoom' }), { target: { value: '2' } })
    expect(parseFloat(preview.style.width)).toBeCloseTo(426.67, 1) // the 600 px square fills the 160 px window
    await userEvent.click(screen.getByRole('button', { name: /^Add to / }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(sent()).toBe('Y3V0')
    expect(cut).toHaveBeenCalledWith('blob:photo-1', { zoom: 2, cx: 0.5, cy: 0.5 })
  })

  it('adds to an earlier day, and says so on the button', async () => {
    const fetchMock = mockSave()
    const onSaved = vi.fn()
    render(<CheckMeal {...props} onSaved={onSaved} />)
    expect(screen.getByText(/^Today after this/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-12-18' } })
    expect(screen.queryByText(/^Today after this/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Add to .* on Friday · 550 kcal$/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('2026-12-18'))
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toMatchObject({ date: '2026-12-18' })
  })

  it('Reset puts the default crop back', async () => {
    render(<CheckMeal {...props} />)
    const preview = screen.getByRole('img', { name: 'Thumbnail preview' })
    Object.defineProperty(preview, 'naturalWidth', { value: 1600 })
    Object.defineProperty(preview, 'naturalHeight', { value: 1200 })
    fireEvent.load(preview)
    const reset = screen.getByRole('button', { name: 'Reset' })
    expect(reset).toBeDisabled()
    fireEvent.change(screen.getByRole('slider', { name: 'Zoom' }), { target: { value: '3' } })
    expect(reset).toBeEnabled()
    await userEvent.click(reset)
    expect(reset).toBeDisabled()
    expect(screen.getByRole('slider', { name: 'Zoom' })).toHaveValue('1')
  })

  it('counts only ticked items in the total and the button, and Save sends only those', async () => {
    const fetchMock = mockSave()
    const onSaved = vi.fn()
    render(<CheckMeal {...props} onSaved={onSaved} />)
    expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent(/^550 kcal3 items/)
    expect(screen.getByRole('button', { name: /^Add to .* · 550 kcal$/ })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: /Chicken/ }))
    expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent(/^300 kcal2 items/)
    const add = screen.getByRole('button', { name: /^Add to .* · 300 kcal$/ })
    // the nutrients follow the ticks: two items of 20, 10 and 5 g
    expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['40g', '20g', '10g'])

    await userEvent.click(add)
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { items: { name: string }[] }
    expect(body.items.map((i) => i.name)).toEqual(['Rice', 'Tempeh'])
  })

  it('shows the neutral line for today, with the word over and no alert', async () => {
    render(<CheckMeal {...props} today={{ eaten: 1000, target: 500 }} />)
    expect(screen.getByText('Today after this: 1550 of 500 kcal, 1050 kcal over')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: /Rice/ }))
    expect(screen.getByText(/Today after this: 1350 of 500 kcal/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('renders the sheet on document.body and shows the photo from memory only', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const { container } = render(<CheckMeal {...props} />)
    const sheet = screen.getByRole('region', { name: 'Result' })
    expect(container).not.toContainElement(sheet)
    expect(sheet.parentElement).toBe(document.body)
    expect(screen.getByRole('img', { name: 'Your meal' })).toHaveAttribute('src', 'blob:photo-1')
    expect(setItem).not.toHaveBeenCalled()
    setItem.mockRestore()
  })

  it('cannot save with nothing ticked', async () => {
    render(<CheckMeal {...props} />)
    for (const name of ['Rice', 'Chicken', 'Tempeh']) await userEvent.click(screen.getByRole('checkbox', { name: new RegExp(name) }))
    expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent(/^0 kcal0 items/)
    expect(screen.getByRole('button', { name: /^Add to / })).toBeDisabled()
  })

  it('marks estimates, and Close goes back', async () => {
    const onBack = vi.fn()
    render(<CheckMeal {...props} onBack={onBack} />)
    expect(within(screen.getByRole('checkbox', { name: /Chicken/ }).closest('li') as HTMLElement).getByText('estimate')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('Edit items lets the name and kcal of an item change before saving', async () => {
    const fetchMock = mockSave()
    render(<CheckMeal {...props} />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit items' }))
    const kcal = screen.getByLabelText('Rice kcal')
    await userEvent.clear(kcal)
    await userEvent.type(kcal, '300')
    expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent(/^650 kcal3 items/)
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    await userEvent.click(screen.getByRole('button', { name: /^Add to / }))
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { items: { kcal: number }[] }
    expect(body.items[0]?.kcal).toBe(300)
  })
  it('shows one chip per origin and saves it with the meal', async () => {
    const fetchMock = mockSave()
    const onSaved = vi.fn()
    render(<CheckMeal {...props} origins={['restaurant', 'packaged']} onSaved={onSaved} />)
    expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent('Restaurant')
    expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent('Packaged')
    await userEvent.click(screen.getByRole('button', { name: /^Add to / }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { origins?: string[] }
    expect(body.origins).toEqual(['restaurant', 'packaged'])
  })

  it('shows no chip and sends no origin when none was given', async () => {
    const fetchMock = mockSave()
    render(<CheckMeal {...props} />)
    expect(screen.getByRole('region', { name: 'Result' })).not.toHaveTextContent(/Home-cooked|Restaurant|Packaged/)
    await userEvent.click(screen.getByRole('button', { name: /^Add to / }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)).not.toContain('origins')
  })
})
