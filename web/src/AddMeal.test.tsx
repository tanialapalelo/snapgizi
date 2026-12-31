import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AddMeal } from './AddMeal'
import type { Meal } from './api'

const meal: Meal = {
  id: '11111111-1111-4111-8111-111111111111', slot: 'lunch', name: 'Soto', kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0,
  eaten_at: '2026-12-19T08:00:00Z', has_thumbnail: false, origins: ['restaurant'], items: [],
}

function mockApi() {
  const fetchMock = vi.fn(() => Promise.resolve(Response.json({ id: 'x' }, { status: 201 })))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
const sent = (f: ReturnType<typeof mockApi>) => JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as Record<string, unknown>

describe('AddMeal origin', () => {
  afterEach(() => vi.unstubAllGlobals())

  async function fill() {
    await userEvent.type(screen.getByLabelText('Meal'), 'Toast')
    await userEvent.type(screen.getByLabelText('Energy (kcal)'), '100')
    await userEvent.type(screen.getByLabelText('Protein (g)'), '3')
  }

  it('sets an origin on a new meal', async () => {
    const fetchMock = mockApi()
    render(<AddMeal onSaved={() => undefined} onCancel={() => undefined} />)
    await fill()
    await userEvent.click(screen.getByRole('button', { name: 'Home-cooked' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save meal' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(sent(fetchMock).origins).toEqual(['home_cooked'])
  })

  it('shows a decorative check mark on the chosen chip only', async () => {
    render(<AddMeal onSaved={() => undefined} onCancel={() => undefined} />)
    const chosen = screen.getByRole('button', { name: 'Home-cooked' })
    const other = screen.getByRole('button', { name: 'Packaged' })
    expect(chosen.querySelector('svg')).toBeNull()
    await userEvent.click(chosen)
    const mark = chosen.querySelector('svg')
    expect(mark).not.toBeNull()
    expect(mark).toHaveAttribute('aria-hidden', 'true')
    expect(chosen).toHaveAttribute('aria-pressed', 'true')
    expect(other.querySelector('svg')).toBeNull()
  })

  it('toggles two origins independently on a new meal', async () => {
    const fetchMock = mockApi()
    render(<AddMeal onSaved={() => undefined} onCancel={() => undefined} />)
    await fill()
    await userEvent.click(screen.getByRole('button', { name: 'Restaurant' }))
    await userEvent.click(screen.getByRole('button', { name: 'Home-cooked' }))
    expect(screen.getByRole('button', { name: 'Restaurant' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Home-cooked' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Packaged' })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Restaurant' }))
    expect(screen.getByRole('button', { name: 'Home-cooked' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Packaged' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save meal' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(sent(fetchMock).origins).toEqual(['home_cooked', 'packaged'])
  })

  it('sends no origin for a new meal that has none', async () => {
    const fetchMock = mockApi()
    render(<AddMeal onSaved={() => undefined} onCancel={() => undefined} />)
    await fill()
    await userEvent.click(screen.getByRole('button', { name: 'Save meal' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect('origins' in sent(fetchMock)).toBe(false)
  })

  it('shows the saved origin on edit and clears it with a second tap', async () => {
    const fetchMock = mockApi()
    render(<AddMeal meal={meal} onSaved={() => undefined} onCancel={() => undefined} />)
    const chip = screen.getByRole('button', { name: 'Restaurant' })
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(chip)
    await userEvent.click(screen.getByRole('button', { name: 'Save meal' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(sent(fetchMock).origins).toEqual([])
  })

  it('adds an origin on edit', async () => {
    const fetchMock = mockApi()
    render(<AddMeal meal={meal} onSaved={() => undefined} onCancel={() => undefined} />)
    await userEvent.click(screen.getByRole('button', { name: 'Packaged' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save meal' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(sent(fetchMock).origins).toEqual(['restaurant', 'packaged'])
  })
})

describe('AddMeal delete', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers Delete meal only when editing, and asks first', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })))
    vi.stubGlobal('fetch', fetchMock)
    const onSaved = vi.fn()
    const user = userEvent.setup()
    const { unmount } = render(<AddMeal onSaved={() => undefined} onCancel={() => undefined} />)
    expect(screen.queryByRole('button', { name: 'Delete meal' })).not.toBeInTheDocument()
    unmount()

    render(<AddMeal meal={meal} onSaved={onSaved} onCancel={() => undefined} />)
    await user.click(screen.getByRole('button', { name: 'Delete meal' }))
    expect(fetchMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(fetchMock).toHaveBeenCalledWith(`/api/meals/${meal.id}`, { method: 'DELETE' })
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it('shows a failed delete next to the confirm buttons', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('network'))))
    const user = userEvent.setup()
    render(<AddMeal meal={meal} onSaved={() => undefined} onCancel={() => undefined} />)
    await user.click(screen.getByRole('button', { name: 'Delete meal' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await within(screen.getByRole('alertdialog')).findByRole('alert')).toHaveTextContent('The server is not reachable')
  })
})
