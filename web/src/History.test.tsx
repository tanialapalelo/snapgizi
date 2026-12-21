import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { History } from './History'

const targets = { kcal: 2040, protein_g: 126, carbs_g: 243.8, fat_g: 62.3 }
const meal = { id: '11111111-1111-4111-8111-111111111111', slot: 'lunch', name: 'Soto', kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0, eaten_at: '2026-12-19T08:00:00Z', has_thumbnail: false, items: [{ id: 1, name: 'Soto', portion: '', kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0, uncertain: false }] }
const dayBody = { date: '2026-12-19', totals: { kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0 }, meals: [meal] }

function mockApi() {
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${path}`
    if (key === 'GET /api/history') return new Response(JSON.stringify({ days: [{ date: '2026-12-19', totals: dayBody.totals }] }))
    if (key === 'GET /api/days/2026-12-19') return new Response(JSON.stringify(dayBody))
    if (key === `PUT /api/meals/${meal.id}`) return new Response(JSON.stringify({ ...meal, name: 'Soto ayam' }))
    if (key === `DELETE /api/meals/${meal.id}`) return new Response(null, { status: 204 })
    throw new TypeError('network')
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function openDay() {
  const user = userEvent.setup()
  render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)
  await user.click(await screen.findByRole('button', { name: '2026-12-19' }))
  await screen.findByText('Soto')
  return user
}

describe('History', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists days with totals against the target', async () => {
    mockApi()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)
    expect(await screen.findByText('300 of 2040 kcal')).toBeInTheDocument()
  })

  it('asks before deleting, and deletes only after the yes', async () => {
    const fetchMock = mockApi()
    const user = await openDay()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)

    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keep it' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(fetchMock).toHaveBeenCalledWith(`/api/meals/${meal.id}`, { method: 'DELETE' })
  })

  it('edits a meal under the same id', async () => {
    const fetchMock = mockApi()
    const user = await openDay()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const name = screen.getByLabelText('Meal')
    await user.clear(name)
    await user.type(name, 'Soto ayam')
    await user.click(screen.getByRole('button', { name: 'Save meal' }))

    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(put?.[0]).toBe(`/api/meals/${meal.id}`)
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({ id: meal.id, name: 'Soto ayam', kcal: 300 })
  })

  it('tells its parent while a meal is being edited, so the nav can hide', async () => {
    mockApi()
    const onEditing = vi.fn()
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} onEditing={onEditing} />)
    await user.click(await screen.findByRole('button', { name: '2026-12-19' }))
    await screen.findByText('Soto')
    expect(onEditing).toHaveBeenLastCalledWith(false)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(onEditing).toHaveBeenLastCalledWith(true)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onEditing).toHaveBeenLastCalledWith(false)
  })

  it('opens a meal thumbnail larger and closes it again', async () => {
    mockApi()
    const withThumb = { ...meal, has_thumbnail: true }
    vi.stubGlobal('fetch', vi.fn(async (path: string) => {
      if (path === '/api/history') return new Response(JSON.stringify({ days: [{ date: '2026-12-19', totals: dayBody.totals }] }))
      return new Response(JSON.stringify({ ...dayBody, meals: [withThumb] }))
    }))
    const user = await openDay()
    await user.click(screen.getByRole('button', { name: 'Show photo of Soto' }))
    const dialog = screen.getByRole('dialog', { name: 'Soto' })
    expect(within(dialog).getByRole('img', { name: 'Soto' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show photo of Soto' })).toHaveFocus()
    expect(screen.getByText('Soto')).toBeInTheDocument()
  })
})
