import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AddMeal } from './AddMeal'
import type { Meal } from './api'

const meal: Meal = {
  id: '11111111-1111-4111-8111-111111111111', slot: 'lunch', name: 'Soto', kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0,
  eaten_at: '2026-12-19T08:00:00Z', has_thumbnail: false, origins: ['restaurant'], items: [],
}

/** `answer` gets every request but the one for the meals eaten before. */
function stubApi(answer: (path: string, init?: RequestInit) => Promise<Response>, recent: unknown[] = []) {
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) => (path === '/api/meals/recent' ? Promise.resolve(Response.json({ meals: recent })) : answer(path, init)))
}

function mockApi() {
  const fetchMock = vi.fn(() => Promise.resolve(Response.json({ id: 'x' }, { status: 201 })))
  stubApi(fetchMock)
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
    stubApi(fetchMock)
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
    stubApi(vi.fn(() => Promise.reject(new TypeError('network'))))
    const user = userEvent.setup()
    render(<AddMeal meal={meal} onSaved={() => undefined} onCancel={() => undefined} />)
    await user.click(screen.getByRole('button', { name: 'Delete meal' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await within(screen.getByRole('alertdialog')).findByRole('alert')).toHaveTextContent('The server is not reachable')
  })
})

describe('AddMeal estimate', () => {
  afterEach(() => vi.unstubAllGlobals())

  const estimate = { name: 'Nasi goreng', kcal: 555, protein_g: 17.4, carbs_g: 63.1, fat_g: 24.2, items: [{ name: 'Nasi goreng', portion: '1 plate', kcal: 555 }] }
  function mockEstimate(reply: () => Response = () => Response.json(estimate)) {
    const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>((path) => Promise.resolve(path === '/api/meals/estimate' ? reply() : Response.json({ id: 'x' }, { status: 201 })))
    stubApi(fetchMock)
    return fetchMock
  }
  const bodyOf = (f: ReturnType<typeof mockEstimate>, path: string) =>
    JSON.parse(String(f.mock.calls.find(([p]) => p === path)?.[1]?.body)) as Record<string, unknown>

  it('fills every field from a description, and saves what I changed', async () => {
    const fetchMock = mockEstimate()
    const onSaved = vi.fn()
    render(<AddMeal onSaved={onSaved} onCancel={() => undefined} />)
    await userEvent.click(screen.getByRole('button', { name: 'Restaurant' }))
    await userEvent.type(screen.getByLabelText('Describe it (optional)'), 'nasi goreng, one plate')
    await userEvent.click(screen.getByRole('button', { name: 'Estimate with AI' }))
    await waitFor(() => expect(screen.getByLabelText('Energy (kcal)')).toHaveValue('555'))
    expect(bodyOf(fetchMock, '/api/meals/estimate')).toEqual({ text: 'nasi goreng, one plate', origins: ['restaurant'] })
    expect(screen.getByLabelText('Meal')).toHaveValue('Nasi goreng')
    expect(screen.getByLabelText('Carbs (g, optional)')).toHaveValue('63.1')
    expect(screen.getByLabelText('Fat (g, optional)')).toHaveValue('24.2')
    expect(screen.getByRole('list', { name: 'What the estimate counted' })).toHaveTextContent('Nasi goreng 1 plate555 kcal')
    // nothing is saved by estimating
    expect(onSaved).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const protein = screen.getByLabelText('Protein (g)')
    expect(protein).toHaveValue('17.4')
    await userEvent.clear(protein)
    await userEvent.type(protein, '20')
    await userEvent.click(screen.getByRole('button', { name: 'Save meal' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const saved = bodyOf(fetchMock, '/api/meals')
    expect(saved).toMatchObject({ name: 'Nasi goreng', kcal: 555, protein_g: 20, carbs_g: 63.1, fat_g: 24.2 })
    expect(saved).not.toHaveProperty('text')
  })

  it('keeps a name I typed myself', async () => {
    mockEstimate()
    render(<AddMeal onSaved={() => undefined} onCancel={() => undefined} />)
    await userEvent.type(screen.getByLabelText('Meal'), 'Makan di Bu Tini')
    await userEvent.type(screen.getByLabelText('Describe it (optional)'), 'nasi goreng')
    await userEvent.click(screen.getByRole('button', { name: 'Estimate with AI' }))
    await waitFor(() => expect(screen.getByLabelText('Energy (kcal)')).toHaveValue('555'))
    expect(screen.getByLabelText('Meal')).toHaveValue('Makan di Bu Tini')
  })

  it('says why an estimate failed, and leaves the form usable', async () => {
    mockEstimate(() => Response.json({ error: 'estimate_limit', message: 'Type the numbers yourself.' }, { status: 429 }))
    render(<AddMeal onSaved={() => undefined} onCancel={() => undefined} />)
    await userEvent.click(screen.getByRole('button', { name: 'Estimate with AI' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Say what you ate first')
    await userEvent.type(screen.getByLabelText('Energy (kcal)'), '100')
    await userEvent.type(screen.getByLabelText('Describe it (optional)'), 'soto')
    await userEvent.click(screen.getByRole('button', { name: 'Estimate with AI' }))
    expect(await screen.findByText('Type the numbers yourself.')).toBeInTheDocument()
    expect(screen.getByLabelText('Energy (kcal)')).toHaveValue('100')
    expect(screen.getByRole('button', { name: 'Save meal' })).toBeEnabled()
  })

  it('re-estimates a saved meal, keeping its name, and saves it only on Save meal', async () => {
    const fetchMock = mockEstimate()
    const onSaved = vi.fn()
    render(<AddMeal meal={meal} onSaved={onSaved} onCancel={() => undefined} />)
    await userEvent.type(screen.getByLabelText('Describe it (optional)'), 'two bowls')
    await userEvent.click(screen.getByRole('button', { name: 'Estimate with AI' }))
    await waitFor(() => expect(screen.getByLabelText('Energy (kcal)')).toHaveValue('555'))
    expect(screen.getByLabelText('Meal')).toHaveValue('Soto')
    expect(onSaved).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Save meal' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(bodyOf(fetchMock, `/api/meals/${meal.id}`)).toMatchObject({ name: 'Soto', kcal: 555 })
  })
})

describe('AddMeal eaten before', () => {
  afterEach(() => vi.unstubAllGlobals())

  const before = (name: string, kcal: number, origins: string[] = []) => ({ name, kcal, protein_g: 12.5, carbs_g: 40, fat_g: 8, origins })
  const list = [before('Soto ayam', 312, ['restaurant']), before('Bubur ayam', 320), before('Kopi', 5), before('Roti', 150), before('Mie', 400), before('Gado-gado', 380)]

  it('fills the form from a tapped meal, without the AI, and saves what I changed', async () => {
    const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(() => Promise.resolve(Response.json({ id: 'x' }, { status: 201 })))
    stubApi(fetchMock, list)
    const onSaved = vi.fn()
    render(<AddMeal onSaved={onSaved} onCancel={() => undefined} />)
    const group = await screen.findByRole('group', { name: 'Eaten before' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Soto ayam 312 kcal', 'Bubur ayam 320 kcal', 'Kopi 5 kcal', 'Roti 150 kcal', 'Mie 400 kcal'])

    // typing narrows the whole list, not only the five shown
    await userEvent.type(screen.getByLabelText('Meal'), 'gado')
    expect(within(group).getAllByRole('button')).toHaveLength(1)
    await userEvent.clear(screen.getByLabelText('Meal'))
    await userEvent.click(screen.getByRole('button', { name: 'Soto ayam 312 kcal' }))
    expect(screen.getByLabelText('Meal')).toHaveValue('Soto ayam')
    expect(screen.getByRole('button', { name: 'Restaurant' })).toHaveAttribute('aria-pressed', 'true')
    expect(fetchMock).not.toHaveBeenCalled()

    await userEvent.clear(screen.getByLabelText('Energy (kcal)'))
    await userEvent.type(screen.getByLabelText('Energy (kcal)'), '350')
    await userEvent.click(screen.getByRole('button', { name: 'Save meal' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({ name: 'Soto ayam', kcal: 350, protein_g: 12.5, carbs_g: 40, fat_g: 8, origins: ['restaurant'] })
  })

  it('is not there when editing, nor when the list cannot be loaded', async () => {
    stubApi(() => Promise.reject(new TypeError('network')), list)
    const { unmount } = render(<AddMeal meal={meal} onSaved={() => undefined} onCancel={() => undefined} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('group', { name: 'Eaten before' })).not.toBeInTheDocument()
    unmount()
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('network')))
    render(<AddMeal onSaved={() => undefined} onCancel={() => undefined} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('group', { name: 'Eaten before' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
