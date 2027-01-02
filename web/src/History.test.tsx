import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { History } from './History'

const targets = { kcal: 2040, protein_g: 126, carbs_g: 243.8, fat_g: 62.3 }
const meal = { id: '11111111-1111-4111-8111-111111111111', slot: 'lunch', name: 'Soto', kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0, eaten_at: '2026-12-19T08:00:00Z', has_thumbnail: false, origins: [], items: [{ id: 1, name: 'Soto', portion: '', kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0, uncertain: false }] }
const dayBody = { date: '2026-12-19', totals: { kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0 }, meals: [meal] }

/** `answer` gets every request but the one for the weights, which has its own list. */
function stubApi(answer: (path: string, init?: RequestInit) => Promise<Response>, weights: { date: string; weight_kg: number }[] = []) {
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
    if (!path.startsWith('/api/weight/history')) return answer(path, init)
    const q = new URLSearchParams(path.split('?')[1])
    return Promise.resolve(Response.json({ weights: weights.filter((w) => w.date >= (q.get('from') ?? '') && w.date <= (q.get('to') ?? '')) }))
  })
}

function mockApi() {
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${path}`
    if (key === 'GET /api/history') return new Response(JSON.stringify({ days: [{ date: '2026-12-19', meals: 1, totals: dayBody.totals }] }))
    if (key === 'GET /api/days/2026-12-19') return new Response(JSON.stringify(dayBody))
    if (key === `PUT /api/meals/${meal.id}`) return new Response(JSON.stringify({ ...meal, name: 'Soto ayam' }))
    if (key === `DELETE /api/meals/${meal.id}`) return new Response(null, { status: 204 })
    throw new TypeError('network')
  })
  stubApi(fetchMock)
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
    expect(row).toHaveTextContent('of 2040')
    expect(row).not.toHaveTextContent('over')
    // the day in its circle, with an arc for 300 of 2040 kcal
    expect(row).toHaveTextContent(/^19/)
    expect(Number(row.querySelector('circle + circle')?.getAttribute('stroke-dasharray')?.split(' ')[0])).toBeCloseTo(14.7, 1)
  })

  it('lists a workouts-only day as "no meals logged", and opens it to its workouts', async () => {
    const workout = { id: 'w1', name: 'Swimming', minutes: 30, kcal: 210, done_at: '2026-12-19T01:00:00Z', video_id: null, hand_typed: false }
    stubApi(vi.fn(async (path: string) => {
      if (path === '/api/history') return new Response(JSON.stringify({ days: [{ date: '2026-12-19', meals: 0, totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } }] }))
      return new Response(JSON.stringify({ date: '2026-12-19', totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }, meals: [], workouts: [workout], workouts_kcal: 210 }))
    }))
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)
    const row = await screen.findByRole('button', { name: 'Saturday 19 December' })
    expect(row).toHaveTextContent('no meals logged')
    expect(row.querySelector('circle')).toBeNull()
    expect(document.querySelector('.chart-bar')).toBeNull()
    expect(screen.getByText('No meals this week')).toBeInTheDocument()
    await user.click(row)
    expect(await screen.findByText('Swimming · 30 min')).toBeInTheDocument()
    expect(screen.getByText('about 210 kcal burned')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Add to / })).toHaveLength(4)
    expect(screen.queryByRole('button', { name: 'Add workout' })).not.toBeInTheDocument()
  })

  it('changes the tiles, the chart and the rows together with the period', async () => {
    const days = [
      { date: '2026-12-19', meals: 2, totals: dayBody.totals },
      { date: '2026-12-18', meals: 1, totals: { ...dayBody.totals, kcal: 2500 } },
      { date: '2026-12-10', meals: 1, totals: { ...dayBody.totals, kcal: 1000 } },
    ]
    // a workouts-only day, listed but outside the average and the count
    days.push({ date: '2026-12-16', meals: 0, totals: { ...dayBody.totals, kcal: 0 } })
    stubApi(vi.fn(async () => new Response(JSON.stringify({ days }))))
    const tiles = (period: string) => within(screen.getByLabelText(`Average ${period}`)).getAllByRole('definition').map((d) => d.textContent)
    const bars = () => Array.from(document.querySelectorAll<HTMLElement>('.chart-bar')).map((b) => [b.parentElement?.dataset.date, b.style.height])
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)

    // This week: 300 and 2500 kcal, so 1400 a day, 69% of 2040. Over target stays neutral.
    expect(await screen.findByRole('button', { name: 'Saturday 19 December' })).toBeInTheDocument()
    expect(tiles('this week')).toEqual(['1400', '69%', '2'])
    expect(screen.getByRole('button', { name: 'Wednesday 16 December' })).toHaveTextContent('no meals logged')
    expect(screen.getByRole('button', { name: 'Friday 18 December' })).toHaveTextContent('of 2040, over')
    // over target the arc is just full, and the bar rises past the target line
    expect(screen.getByRole('button', { name: 'Friday 18 December' }).querySelector('circle + circle')).toHaveAttribute('stroke-dasharray', '100 100')
    expect(bars()).toEqual([['2026-12-18', '100%'], ['2026-12-19', '12%']])
    expect(document.querySelector('.chart-line[data-target]')).toHaveStyle({ bottom: '81.6%' })
    expect(document.querySelectorAll('.chart-day')).toHaveLength(7)
    // one image to a screen reader
    expect(screen.getByRole('img', { name: 'Calories a day against a target of 2040 kcal' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Thursday 10 December' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Last week' }))
    expect(tiles('last week')).toEqual(['1000', '49%', '1'])
    expect(bars()).toEqual([['2026-12-10', '49%']])
    expect(screen.queryByRole('button', { name: 'Friday 18 December' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Last week' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Month' }))
    expect(tiles('in December 2026')).toEqual(['1267', '62%', '3'])
    expect(bars()).toHaveLength(3)
    expect(document.querySelectorAll('.chart-day')).toHaveLength(31)
  })

  it('steps to an earlier month, where every day can be opened', async () => {
    const days: Record<string, unknown[]> = { '2026-11': [{ date: '2026-11-03', meals: 1, totals: dayBody.totals }] }
    stubApi(vi.fn(async (path: string) => Response.json(path.startsWith('/api/history') ? { days: days[path.split('month=')[1] ?? ''] ?? [] } : { ...dayBody, date: '2026-11-03' })))
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)
    expect(await screen.findByText('No meals this week')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Earlier month' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Month' }))
    expect(await screen.findByText('No meals in December 2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Later month' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Earlier month' }))
    await user.click(await screen.findByRole('button', { name: 'Tuesday 3 November' }))
    await user.click(await screen.findByRole('button', { name: 'Back to History' }))
    // still on the month it was opened from
    expect(await screen.findByText('November 2026')).toBeInTheDocument()
  })

  it('draws the weights of the period as one line, and nothing when there are none', async () => {
    const weights = [{ date: '2026-12-08', weight_kg: 71 }, { date: '2026-12-15', weight_kg: 70.5 }, { date: '2026-12-19', weight_kg: 69.8 }]
    stubApi(async () => Response.json({ days: [] }), weights)
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)
    const chart = await screen.findByRole('img', { name: 'Weight: 69.8 kg on Saturday 19 December, from 70.5 kg on Tuesday 15 December' })
    expect(chart.querySelectorAll('.weight-dot')).toHaveLength(2)
    expect(chart).toHaveTextContent('Sat 19: 69.8 kg')
    // 69 to 71 kg: the scale holds both weights
    expect(chart.querySelector('polyline')).toHaveAttribute('points', '21.4,25 78.6,60')
    await user.click(screen.getByRole('button', { name: 'Last week' }))
    expect(await screen.findByRole('img', { name: 'Weight: 71 kg on Tuesday 8 December' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Month' }))
    await user.click(screen.getByRole('button', { name: 'Earlier month' }))
    await screen.findByText('No meals in November 2026')
    expect(screen.queryByRole('img', { name: /^Weight/ })).not.toBeInTheDocument()
  })

  it('shows the days even when the weights cannot be loaded', async () => {
    vi.stubGlobal('fetch', async (path: string) => {
      if (path.startsWith('/api/weight')) throw new TypeError('network')
      return Response.json({ days: [{ date: '2026-12-19', meals: 1, totals: dayBody.totals }] })
    })
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} />)
    expect(await screen.findByRole('button', { name: 'Saturday 19 December' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('moves a meal to another day and opens that day', async () => {
    const fetchMock = mockApi()
    fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return Response.json(meal)
      return Response.json(path.endsWith('2026-12-17') ? { ...dayBody, date: '2026-12-17' } : path === '/api/history' ? { days: [{ date: '2026-12-19', meals: 1, totals: dayBody.totals }] } : dayBody)
    })
    const user = await openDay()
    await user.click(screen.getByRole('button', { name: 'Edit Soto' }))
    expect(screen.getByLabelText('Day')).toHaveValue('2026-12-19')
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-12-17' } })
    await user.click(screen.getByRole('button', { name: 'Save meal' }))
    expect(await screen.findByRole('heading', { name: 'Thursday 17 December' })).toBeInTheDocument()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({ date: '2026-12-17' })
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
    // the ring, as on Today
    expect(screen.getByRole('group', { name: 'Calories' })).toHaveTextContent('of 2040 kcal')
  })

  it('adds a forgotten meal to the open day, and loads that day again', async () => {
    const fetchMock = mockApi()
    fetchMock.mockImplementation(async (_path: string, init?: RequestInit) =>
      init?.method === 'POST' ? Response.json(meal, { status: 201 }) : Response.json(dayBody),
    )
    const onEditing = vi.fn()
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} openDate="2026-12-19" onBack={() => undefined} onEditing={onEditing} />)
    await user.click(await screen.findByRole('button', { name: 'Add to Dinner' }))
    expect(onEditing).toHaveBeenLastCalledWith(true)
    // the page already says which day it is
    expect(screen.queryByLabelText('Day')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Meal'), 'Sate')
    await user.type(screen.getByLabelText('Energy (kcal)'), '400')
    await user.type(screen.getByLabelText('Protein (g)'), '25')
    await user.click(screen.getByRole('button', { name: 'Save meal' }))
    expect(await screen.findByText('Soto')).toBeInTheDocument()
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ slot: 'dinner', date: '2026-12-19' })
    expect(fetchMock.mock.calls.filter(([path]) => path === '/api/days/2026-12-19')).toHaveLength(2)
  })

  it('offers no adding on a day to come', async () => {
    const empty = { ...dayBody, date: '2026-12-21', meals: [] }
    stubApi(vi.fn(async () => Response.json(empty)))
    render(<History timezone="Asia/Jakarta" targets={targets} openDate="2026-12-21" onBack={() => undefined} />)
    expect(await screen.findByText('No meals logged')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Add/ })).not.toBeInTheDocument()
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
    expect(screen.queryByText('No meals logged')).not.toBeInTheDocument()

    answer(new Response(JSON.stringify(dayBody)))
    expect(await screen.findByText('Soto')).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Loading meals' })).not.toBeInTheDocument()
  })

  it('goes back to where the day was opened from', async () => {
    mockApi()
    const onBack = vi.fn()
    const user = userEvent.setup()
    const { unmount } = render(<History timezone="Asia/Jakarta" targets={targets} openDate="2026-12-19" onBack={onBack} />)
    await user.click(await screen.findByRole('button', { name: 'Back to Today' }))
    expect(onBack).toHaveBeenCalledTimes(1)
    unmount()

    render(<History timezone="Asia/Jakarta" targets={targets} onBack={onBack} />)
    await user.click(await screen.findByRole('button', { name: 'Saturday 19 December' }))
    await user.click(screen.getByRole('button', { name: 'Back to History' }))
    expect(await screen.findByRole('heading', { name: 'History' })).toBeInTheDocument()
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('says where the food was from, only when it is known', async () => {
    const other = { ...meal, id: 'b', name: 'Es teh', origins: [] }
    stubApi(vi.fn(async () => new Response(JSON.stringify({ ...dayBody, meals: [{ ...meal, origins: ['home_cooked', 'packaged'] }, other] }))))
    render(<History timezone="Asia/Jakarta" targets={targets} openDate="2026-12-19" onBack={() => undefined} />)
    expect(await screen.findByRole('button', { name: 'Edit Soto' })).toHaveTextContent('Home-cooked, Packaged')
    expect(screen.getByRole('button', { name: 'Edit Es teh' })).not.toHaveTextContent(/Home-cooked|Packaged|Restaurant/)
  })

  it('asks before deleting, and deletes only after the yes', async () => {
    const fetchMock = mockApi()
    const user = await openDay()
    expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Edit Soto' }))
    await user.click(screen.getByRole('button', { name: 'Delete meal' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)

    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keep it' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Delete meal' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(fetchMock).toHaveBeenCalledWith(`/api/meals/${meal.id}`, { method: 'DELETE' })
  })

  it('hides the nav while a meal is edited or deleted, and shows a failed delete by the buttons', async () => {
    const fetchMock = mockApi()
    const onEditing = vi.fn()
    const user = userEvent.setup()
    render(<History timezone="Asia/Jakarta" targets={targets} onBack={() => undefined} onEditing={onEditing} />)
    await user.click(await screen.findByRole('button', { name: 'Saturday 19 December' }))
    await screen.findByText('Soto')
    expect(onEditing).toHaveBeenLastCalledWith(false)

    await user.click(screen.getByRole('button', { name: 'Edit Soto' }))
    await user.click(screen.getByRole('button', { name: 'Delete meal' }))
    expect(onEditing).toHaveBeenLastCalledWith(true)

    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError('network')
    })
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await within(screen.getByRole('alertdialog')).findByRole('alert')).toHaveTextContent('The server is not reachable')

    await user.click(screen.getByRole('button', { name: 'Keep it' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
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
    stubApi(vi.fn(async (path: string) => {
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
    stubApi(vi.fn(async (path: string) => {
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
