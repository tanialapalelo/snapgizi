import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EditItems } from './EditItems'
import type { Meal } from './api'

const item = (id: number, name: string, kcal: number) => ({ id, name, portion: '', kcal, protein_g: 1, carbs_g: 2, fat_g: 3, uncertain: false })
const meal: Meal = {
  id: '11111111-1111-4111-8111-111111111111', slot: 'snack', name: 'A, B, C', kcal: 60, protein_g: 3, carbs_g: 6, fat_g: 9,
  eaten_at: '2026-12-19T08:00:00Z', has_thumbnail: true, origins: [], items: [item(1, 'A', 10), item(2, 'B', 20), item(3, 'C', 30)],
}

function mockApi() {
  const fetchMock = vi.fn((_path: string, init?: RequestInit) => {
    if (init?.method === 'DELETE' && _path.includes('/items/')) return Promise.resolve(new Response(JSON.stringify(meal)))
    if (init?.method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }))
    return Promise.resolve(new Response(JSON.stringify(meal)))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('EditItems', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('removes two of six items and saves in one request, with no error', async () => {
    const fetchMock = mockApi()
    const onSaved = vi.fn()
    const user = userEvent.setup()
    const six = [1, 2, 3, 4, 5, 6].map((i) => item(i, `Item ${i}`, i * 10))
    render(<EditItems meal={{ ...meal, items: six }} onSaved={onSaved} onCancel={() => undefined} />)

    await user.click(screen.getByRole('button', { name: 'Remove item 2' }))
    await user.click(screen.getByRole('button', { name: 'Remove item 4' })) // Item 5 after the first removal
    expect(screen.getAllByRole('group')).toHaveLength(5) // four items and the origin chips
    await user.click(screen.getByRole('button', { name: 'Save meal' }))

    const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')
    expect(puts).toHaveLength(1)
    expect(JSON.parse(String(puts[0]?.[1]?.body))).toEqual({ slot: 'snack', items: [], remove_items: [2, 5] })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('lists every item and sends only the one that changed', async () => {
    const fetchMock = mockApi()
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(<EditItems meal={meal} onSaved={onSaved} onCancel={() => undefined} />)
    expect(screen.getByLabelText('Item 1')).toHaveValue('A')
    expect(screen.getByLabelText('Item 2')).toHaveValue('B')
    expect(screen.getByLabelText('Item 3')).toHaveValue('C')

    const kcal = screen.getByLabelText('Energy (kcal) of item 2')
    await user.clear(kcal)
    await user.type(kcal, '25')
    await user.click(screen.getByRole('button', { name: 'Save meal' }))

    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(put?.[0]).toBe(`/api/meals/${meal.id}`)
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({
      slot: 'snack',
      items: [{ id: 2, name: 'B', kcal: 25, protein_g: 1, carbs_g: 2, fat_g: 3 }],
    })
    expect(onSaved).toHaveBeenCalled()
  })

  it('removes an item only when Save meal is pressed, and asks before deleting the meal when the last one goes', async () => {
    const fetchMock = mockApi()
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(<EditItems meal={{ ...meal, items: [item(1, 'A', 10), item(2, 'B', 20)] }} onSaved={onSaved} onCancel={() => undefined} />)

    await user.click(screen.getByRole('button', { name: 'Remove item 1' }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await screen.findByLabelText('Item 1')).toHaveValue('B')
    expect(screen.queryByLabelText('Item 2')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save meal' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')
    expect(puts).toHaveLength(1)
    expect(JSON.parse(String(puts[0]?.[1]?.body))).toEqual({ slot: 'snack', items: [], remove_items: [1] })
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('leaves the meal unchanged when Cancel follows a removal', async () => {
    const fetchMock = mockApi()
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(<EditItems meal={{ ...meal, items: [item(1, 'A', 10), item(2, 'B', 20)] }} onSaved={() => undefined} onCancel={onCancel} />)

    await user.click(screen.getByRole('button', { name: 'Remove item 1' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('asks before deleting the meal when the last item goes', async () => {
    const fetchMock = mockApi()
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(<EditItems meal={{ ...meal, items: [item(1, 'A', 10)] }} onSaved={onSaved} onCancel={() => undefined} />)

    await user.click(screen.getByRole('button', { name: 'Remove item 1' }))
    expect(screen.getByRole('alertdialog', { name: 'Delete the whole meal?' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Yes, delete the meal' }))
    expect(fetchMock).toHaveBeenCalledWith(`/api/meals/${meal.id}`, { method: 'DELETE' })
    expect(onSaved).toHaveBeenCalled()
  })
  it('deletes the whole meal from Delete meal after a confirm', async () => {
    const fetchMock = mockApi()
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(<EditItems meal={meal} onSaved={onSaved} onCancel={() => undefined} />)

    await user.click(screen.getByRole('button', { name: 'Delete meal' }))
    expect(fetchMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(fetchMock).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Delete meal' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(fetchMock).toHaveBeenCalledWith(`/api/meals/${meal.id}`, { method: 'DELETE' })
    expect(onSaved).toHaveBeenCalled()
  })

  it('shows a failed delete next to the confirm buttons', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('network'))))
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(<EditItems meal={meal} onSaved={onSaved} onCancel={() => undefined} />)
    await user.click(screen.getByRole('button', { name: 'Delete meal' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(within(screen.getByRole('alertdialog')).getByRole('alert')).toHaveTextContent('The server is not reachable')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('sets, adds to and clears the origins of a multi-item meal', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    const { unmount } = render(<EditItems meal={meal} onSaved={() => undefined} onCancel={() => undefined} />)
    await user.click(screen.getByRole('button', { name: 'Packaged' }))
    await user.click(screen.getByRole('button', { name: 'Save meal' }))
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({ origins: ['packaged'] })
    unmount()

    const { unmount: unmount2 } = render(<EditItems meal={{ ...meal, origins: ['restaurant'] }} onSaved={() => undefined} onCancel={() => undefined} />)
    await user.click(screen.getByRole('button', { name: 'Restaurant' }))
    await user.click(screen.getByRole('button', { name: 'Save meal' }))
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toMatchObject({ origins: [] })
    unmount2()

    render(<EditItems meal={{ ...meal, origins: ['restaurant'] }} onSaved={() => undefined} onCancel={() => undefined} />)
    await user.click(screen.getByRole('button', { name: 'Home-cooked' }))
    expect(screen.getByRole('button', { name: 'Restaurant' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Save meal' }))
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body))).toMatchObject({ origins: ['home_cooked', 'restaurant'] })
  })
})
