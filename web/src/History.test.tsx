import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { History } from './History'

const targets = { kcal: 2040, protein_g: 126, carbs_g: 243.8, fat_g: 62.3 }
const meal = { id: '11111111-1111-4111-8111-111111111111', slot: 'lunch', name: 'Soto', kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0, eaten_at: '2026-12-19T08:00:00Z', has_thumbnail: false, origins: [], items: [{ id: 1, name: 'Soto', portion: '', kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0, uncertain: false }] }
const dayBody = { date: '2026-12-19', totals: { kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0 }, meals: [meal] }

function mockApi() {
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${path}`
    if (key === 'GET /api/history') return new Response(JSON.stringify({ days: [{ date: '2026-12-19', meals: 1, totals: dayBody.totals }] }))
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
  await user.click(await screen.findByRole('button', { name: 'Saturday 19 December' }))
  await screen.findByText('Soto')
  return user
}

describe('History', () => {
  // Sunday 20 December 2026, noon in Jakarta: only Date is faked, timers stay real.
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T05:00:00Z') }))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('shows a day as a row: weekday, meals, kcal and the target', async () => {
    mockApi()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)
    const row = await screen.findByRole('button', { name: 'Saturday 19 December' })
    expect(row).toHaveTextContent('Saturday')
    expect(row).toHaveTextContent('1 meal')
    expect(row).toHaveTextContent('300 kcal')
    expect(row).toHaveTextContent('of 2040 kcal')
    expect(row).not.toHaveTextContent('over')
    // a thin bar, 300 of 2040 kcal, and no mini ring
    expect(row.querySelector('.bar span')).toHaveStyle({ width: '14.7%' })
    expect(row.querySelector('svg')).toBeNull()
  })

  it('lists a workouts-only day as "no meals logged", and opens it to its workouts', async () => {
    const workout = { id: 'w1', name: 'Swimming', minutes: 30, kcal: 210, done_at: '2026-12-19T01:00:00Z', video_id: null, hand_typed: false }
    vi.stubGlobal('fetch', vi.fn(async (path: string) => {
      if (path === '/api/history') return new Response(JSON.stringify({ days: [{ date: '2026-12-19', meals: 0, totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } }] }))
      return new Response(JSON.stringify({ date: '2026-12-19', totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }, meals: [], workouts: [workout], workouts_kcal: 210 }))
    }))
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)
    const row = await screen.findByRole('button', { name: 'Saturday 19 December' })
    expect(row).toHaveTextContent('no meals logged')
    expect(row.querySelector('.bar')).toBeNull()
    expect(screen.getByText('No meals this week')).toBeInTheDocument()
    await user.click(row)
    expect(await screen.findByText('Swimming · 30 min')).toBeInTheDocument()
    expect(screen.getByText('about 210 kcal burned')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Add workout' })).not.toBeInTheDocument()
  })

  it('shows the average a day against the target, and filters by period', async () => {
    const days = [
      { date: '2026-12-19', meals: 2, totals: dayBody.totals },
      { date: '2026-12-18', meals: 1, totals: { ...dayBody.totals, kcal: 2500 } },
      { date: '2026-12-10', meals: 1, totals: { ...dayBody.totals, kcal: 1000 } },
    ]
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ days }))))
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)

    // This week: 300 and 2500 kcal, so 1400 a day, 69% of 2040. Over target stays neutral.
    expect(await screen.findByText('1400 kcal a day')).toBeInTheDocument()
    expect(screen.getByText('average this week, 69% of target')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Friday 18 December' })).toHaveTextContent('of 2040 kcal, over')
    // over target the bar stays full
    expect(screen.getByRole('button', { name: 'Friday 18 December' }).querySelector('.bar span')).toHaveStyle({ width: '100%' })
    expect(screen.queryByRole('button', { name: 'Thursday 10 December' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Last week' }))
    expect(screen.getByText('1000 kcal a day')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Last week' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'This month' }))
    expect(screen.getByText('1267 kcal a day')).toBeInTheDocument()
  })

  it('counts a meal by its local day: just after midnight in Jakarta is the next week', async () => {
    // Sunday 20 Dec 17:30 UTC is Monday 21 Dec 00:30 in Jakarta, so "this week" is already the new one.
    vi.setSystemTime(new Date('2026-12-20T17:30:00Z'))
    mockApi()
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)
    expect(await screen.findByText('No meals this week')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Last week' }))
    expect(screen.getByRole('button', { name: 'Saturday 19 December' })).toBeInTheDocument()
  })

  it('opens a day straight away when asked, under its readable date', async () => {
    mockApi()
    render(<History timezone="Asia/Jakarta" targets={targets} openDate="2026-12-19" onBack={() => undefined} />)
    expect(await screen.findByRole('heading', { name: 'Saturday 19 December' })).toBeInTheDocument()
    expect(await screen.findByText('Soto')).toBeInTheDocument()
    // all four slots, the three without meals as dashed rows
    expect(screen.getByRole('region', { name: 'Dinner' })).toHaveTextContent('Nothing logged')
  })

  it('shows no empty slot rows until the day has loaded', async () => {
    let answer: (r: Response) => void = () => undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Promise<Response>((resolve) => (answer = resolve))),
    )
    render(<History timezone="Asia/Jakarta" targets={targets} openDate="2026-12-19" onBack={() => undefined} />)
    expect(await screen.findByRole('heading', { name: 'Saturday 19 December' })).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Loading meals' })).toBeInTheDocument()
    expect(screen.queryByText('Nothing logged')).not.toBeInTheDocument()

    answer(new Response(JSON.stringify(dayBody)))
    expect(await screen.findByText('Soto')).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Loading meals' })).not.toBeInTheDocument()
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

  it('hides the nav while a delete is confirmed, and shows a failed delete by the buttons', async () => {
    const fetchMock = mockApi()
    const onEditing = vi.fn()
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} onEditing={onEditing} />)
    await user.click(await screen.findByRole('button', { name: 'Saturday 19 December' }))
    await screen.findByText('Soto')
    expect(onEditing).toHaveBeenLastCalledWith(false)

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onEditing).toHaveBeenLastCalledWith(true)

    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError('network')
    })
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await within(screen.getByRole('alertdialog')).findByRole('alert')).toHaveTextContent('The server is not reachable')

    await user.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(onEditing).toHaveBeenLastCalledWith(false)
  })

  it('edits a meal under the same id', async () => {
    const fetchMock = mockApi()
    const user = await openDay()
    await user.click(screen.getByRole('button', { name: 'Edit Soto' }))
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
    await user.click(await screen.findByRole('button', { name: 'Saturday 19 December' }))
    await screen.findByText('Soto')
    expect(onEditing).toHaveBeenLastCalledWith(false)
    await user.click(screen.getByRole('button', { name: 'Edit Soto' }))
    expect(onEditing).toHaveBeenLastCalledWith(true)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onEditing).toHaveBeenLastCalledWith(false)
  })

  it('opens a meal thumbnail larger and closes it again', async () => {
    mockApi()
    const withThumb = { ...meal, has_thumbnail: true }
    vi.stubGlobal('fetch', vi.fn(async (path: string) => {
      if (path === '/api/history') return new Response(JSON.stringify({ days: [{ date: '2026-12-19', meals: 1, totals: dayBody.totals }] }))
      return new Response(JSON.stringify({ ...dayBody, meals: [withThumb] }))
    }))
    const user = await openDay()
    await user.click(screen.getByRole('button', { name: 'Show photo of Soto' }))
    const dialog = screen.getByRole('dialog', { name: 'Soto' })
    // On <body>, so a transformed ancestor cannot make "fixed" page-relative.
    expect(dialog.parentElement).toBe(document.body)
    expect(within(dialog).getByRole('img', { name: 'Soto' })).toBeInTheDocument()
    expect(document.body.style.position).toBe('fixed')
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(document.body.style.position).toBe('')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show photo of Soto' })).toHaveFocus()
    expect(screen.getByText('Soto')).toBeInTheDocument()
  })

  it('closes the photo on a tap outside and on Escape, and locks the page meanwhile', async () => {
    mockApi()
    const withThumb = { ...meal, has_thumbnail: true }
    vi.stubGlobal('fetch', vi.fn(async (path: string) => {
      if (path === '/api/history') return new Response(JSON.stringify({ days: [{ date: '2026-12-19', meals: 1, totals: dayBody.totals }] }))
      return new Response(JSON.stringify({ ...dayBody, meals: [withThumb] }))
    }))
    const user = await openDay()
    await user.click(screen.getByRole('button', { name: 'Show photo of Soto' }))
    await user.click(screen.getByRole('dialog', { name: 'Soto' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show photo of Soto' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.position).toBe('')
  })
})
