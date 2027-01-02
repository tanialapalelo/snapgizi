import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'

type Reply = { status: number; body?: unknown }

// Answers fetch calls by "METHOD path"; anything else is a failure.
function mockApi(routes: Record<string, Reply>) {
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    const reply = routes[`${init?.method ?? 'GET'} ${path}`]
    if (!reply) throw new TypeError('network')
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const targets = { kcal: 2040, protein_g: 126, carbs_g: 243.8, fat_g: 62.3 }
const emptyDay = { date: '2026-12-19', totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }, meals: [] }
const lunchDay = {
  date: '2026-12-19',
  totals: { kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0 },
  meals: [{ id: 'a', slot: 'lunch', name: 'Soto', kcal: 300, protein_g: 12, carbs_g: 0, fat_g: 0, eaten_at: '2026-12-19T05:00:00Z', has_thumbnail: false, origins: [], items: [] }],
}
const me = { email: 'a@example.com', timezone: 'Asia/Jakarta', targets }

describe('App', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('shows the login form without a session', async () => {
    mockApi({ 'GET /api/auth/session': { status: 200, body: { user: null } } })
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  it('shows Today at 0 / target with a session', async () => {
    mockApi({ 'GET /api/auth/session': { status: 200, body: { user: me } }, 'GET /api/today': { status: 200, body: emptyDay } })
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(screen.getByText('a@example.com')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Calories' })).toHaveTextContent(/^2040 left\s*0\s*of 2040 kcal$/)
    expect(screen.getByRole('group', { name: 'Protein' })).toHaveTextContent('0/126gProtein')
    expect(screen.getByRole('group', { name: 'Carbs' })).toHaveTextContent('0/244gCarbs')
    expect(screen.getByRole('group', { name: 'Fat' })).toHaveTextContent('0/62gFat')
  })

  it('shows the nav on Today and Settings, and hides it on Scan and Add meal', async () => {
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: me } },
      'GET /api/today': { status: 200, body: emptyDay },
      'GET /api/weight': { status: 200, body: { weights: [] } },
    })
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { name: 'Today' })
    expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-current', 'page')

    await user.click(screen.getByRole('button', { name: 'Settings' }))
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Settings', current: 'page' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Manual' }))
    expect(await screen.findByLabelText('Meal')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
  })

  it('keeps the rail on forms from 960px, and choosing another place closes the form', async () => {
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query.includes('min-width: 960px') || query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia
    try {
      mockApi({
        'GET /api/auth/session': { status: 200, body: { user: me } },
        'GET /api/today': { status: 200, body: lunchDay },
        'GET /api/history': { status: 200, body: { days: [] } },
        'GET /api/weight': { status: 200, body: { weights: [] } },
      })
      const user = userEvent.setup()
      render(<App />)
      await user.click(await screen.findByRole('button', { name: 'Manual' }))
      expect(await screen.findByLabelText('Meal')).toBeInTheDocument()
      expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Settings' }))
      expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
      expect(screen.queryByLabelText('Meal')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Today' }))
      await user.click(await screen.findByRole('button', { name: 'Edit Soto' }))
      expect(screen.getByLabelText('Meal')).toHaveValue('Soto')
      expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'History' }))
      expect(await screen.findByRole('heading', { name: 'History' })).toBeInTheDocument()
      expect(screen.queryByLabelText('Meal')).not.toBeInTheDocument()
    } finally {
      window.matchMedia = original
    }
  })

  it('reloads Today when I come back to it through the nav', async () => {
    const eaten = { ...emptyDay, totals: { kcal: 300, protein_g: 10, carbs_g: 40, fat_g: 8 } }
    let todayCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/auth/session') return Response.json({ user: me })
        if (path === '/api/history') return Response.json({ days: [] })
        if (path === '/api/today') return Response.json(++todayCalls === 1 ? emptyDay : eaten)
        throw new TypeError('network')
      }),
    )
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { name: 'Today' })
    expect(screen.getByRole('group', { name: 'Calories' })).toHaveTextContent(/^2040 left/)

    await user.click(screen.getByRole('button', { name: 'History' }))
    await screen.findByRole('heading', { name: 'History' })
    await user.click(screen.getByRole('button', { name: 'Today' }))

    expect(await screen.findByRole('group', { name: 'Calories' })).toHaveTextContent(/^1740 left\s*300\s*of 2040 kcal/)
  })

  it('shows no empty slot rows until Today has loaded', async () => {
    let answer: (r: Response) => void = () => undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/auth/session') return Response.json({ user: me })
        if (path === '/api/history') return Response.json({ days: [] })
        if (path === '/api/today') return new Promise<Response>((resolve) => (answer = resolve))
        throw new TypeError('network')
      }),
    )
    render(<App />)
    await screen.findByRole('heading', { name: 'Today' })
    expect(screen.getByRole('status', { name: 'Loading meals' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Add to/ })).not.toBeInTheDocument()

    answer(Response.json(lunchDay))
    expect(await screen.findByText('Soto')).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Loading meals' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add to Dinner' })).toBeInTheDocument()
  })

  it('keeps the meals on screen while Today refreshes, and does not refetch History on every reload', async () => {
    let todayCalls = 0
    let historyCalls = 0
    let answer: (r: Response) => void = () => undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/auth/session') return Response.json({ user: me })
        if (path === '/api/history') {
          historyCalls++
          return Response.json({ days: [] })
        }
        if (path === '/api/today') {
          return ++todayCalls === 1 ? Response.json(lunchDay) : new Promise<Response>((resolve) => (answer = resolve))
        }
        throw new TypeError('network')
      }),
    )
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByText('Soto')).toBeInTheDocument()
    await waitFor(() => expect(historyCalls).toBe(1))

    await user.click(screen.getByRole('button', { name: 'History' }))
    await screen.findByRole('heading', { name: 'History' })
    await user.click(screen.getByRole('button', { name: 'Today' }))

    // the second /api/today is still pending: the last data stays, nothing blanks
    await waitFor(() => expect(todayCalls).toBe(2))
    expect(screen.getByText('Soto')).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Loading meals' })).not.toBeInTheDocument()

    answer(Response.json(lunchDay))
    await waitFor(() => expect(screen.getByText('Soto')).toBeInTheDocument())
    // Today's own load, History's list, and one refresh on leaving it: a Today reload alone adds none
    expect(historyCalls).toBe(3)
  })

  it('shows four slot rows on an empty day, and a tap opens Add meal on that slot', async () => {
    mockApi({ 'GET /api/auth/session': { status: 200, body: { user: me } }, 'GET /api/today': { status: 200, body: emptyDay } })
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { name: 'Today' })
    await screen.findByRole('button', { name: 'Add to Breakfast' })
    for (const name of ['Breakfast', 'Lunch', 'Dinner', 'Snack']) {
      expect(screen.getByRole('button', { name: `Add to ${name}` })).toBeInTheDocument()
    }
    await user.click(screen.getByRole('button', { name: 'Add to Dinner' }))
    expect(screen.getByLabelText('Slot')).toHaveValue('dinner')
  })

  it('has no plus on a filled slot; "Add by hand" opens Add meal with the slot free to choose', async () => {
    mockApi({ 'GET /api/auth/session': { status: 200, body: { user: me } }, 'GET /api/today': { status: 200, body: lunchDay } })
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Soto')
    expect(screen.queryByRole('button', { name: 'Add to Lunch' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add by hand' }))
    await user.selectOptions(screen.getByLabelText('Slot'), 'lunch')
    expect(screen.getByLabelText('Slot')).toHaveValue('lunch')
  })

  it('shows the form in place of the meals, and brings them back on Cancel', async () => {
    mockApi({ 'GET /api/auth/session': { status: 200, body: { user: me } }, 'GET /api/today': { status: 200, body: lunchDay } })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Edit Soto' }))
    expect(screen.getByRole('heading', { name: 'Edit meal' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Meals' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('heading', { name: 'Meals' })).toBeInTheDocument()
  })

  it('keeps Log weight and Add workout on Today', async () => {
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: me } },
      'GET /api/today': { status: 200, body: emptyDay },
      'GET /api/weight': { status: 200, body: { weight_kg: null } },
    })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Log weight' }))
    expect(screen.getByLabelText('Weight today (kg)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Add workout' }))
    expect(screen.getByLabelText('Workout')).toBeInTheDocument()
  })

  it('says Today could not be loaded, and offers no empty slots then', async () => {
    mockApi({ 'GET /api/auth/session': { status: 200, body: { user: me } }, 'GET /api/history': { status: 200, body: { days: [] } } })
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Today could not be loaded')
    expect(screen.queryByRole('status', { name: 'Loading meals' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Add to/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Calories' })).not.toBeInTheDocument() // "2000 left" would be a guess
  })

  it('opens yesterday and all days from the head', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T18:00:00Z') }) // 1 January in Jakarta
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: me } },
      'GET /api/today': { status: 200, body: { ...emptyDay, date: '2027-01-01' } },
      'GET /api/history': { status: 200, body: { days: [] } },
      'GET /api/days/2026-12-31': { status: 200, body: { ...emptyDay, date: '2026-12-31' } },
    })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Yesterday' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Thursday 31 December' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Today' }))
    await user.click(await screen.findByRole('button', { name: 'All days' }))
    expect(await screen.findByRole('heading', { name: 'History' })).toBeInTheDocument()
  })

  it('marks today in the week strip and opens the tapped day', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T05:00:00Z') }) // Sunday in Jakarta
    const thursday = { date: '2026-12-17', totals: { kcal: 300, protein_g: 10, carbs_g: 40, fat_g: 8 }, meals: [] }
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: me } },
      'GET /api/today': { status: 200, body: { ...emptyDay, date: '2026-12-20' } },
      'GET /api/history': { status: 200, body: { days: [{ date: '2026-12-17', meals: 1, totals: thursday.totals }] } },
      'GET /api/days/2026-12-17': { status: 200, body: thursday },
    })
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { name: 'Today' })
    const strip = screen.getByRole('group', { name: 'This week' })
    expect(within(strip).getAllByRole('button')).toHaveLength(7)
    expect(within(strip).getByRole('button', { current: 'date' })).toHaveAccessibleName('Sunday 20 December, today')

    await user.click(within(strip).getByRole('button', { name: 'Thursday 17 December' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Thursday 17 December' })).toBeInTheDocument()
  })

  it('adds by hand to an earlier day, then opens that day', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-19T08:00:00Z') })
    const fetchMock = mockApi({
      'GET /api/auth/session': { status: 200, body: { user: me } },
      'GET /api/today': { status: 200, body: emptyDay },
      'GET /api/history': { status: 200, body: { days: [] } },
      'GET /api/days/2026-12-18': { status: 200, body: { ...lunchDay, date: '2026-12-18' } },
      'POST /api/meals': { status: 201, body: lunchDay.meals[0] },
    })
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { name: 'Today' })
    await user.click(screen.getByRole('button', { name: 'Manual' }))
    expect(screen.getByLabelText('Day')).toHaveValue('2026-12-19')
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-12-18' } })
    await user.type(screen.getByLabelText('Meal'), 'Soto')
    await user.type(screen.getByLabelText('Energy (kcal)'), '300')
    await user.type(screen.getByLabelText('Protein (g)'), '12')
    await user.click(screen.getByRole('button', { name: 'Save meal' }))
    expect(await screen.findByRole('heading', { name: 'Friday 18 December' })).toBeInTheDocument()
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ date: '2026-12-18' })

    // Manual in the nav, from that day, stays on that day
    await user.click(screen.getByRole('button', { name: 'Manual' }))
    expect(screen.getByLabelText('Day')).toHaveValue('2026-12-18')
  })

  it('has no nav on the Scan screen', async () => {
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: me } },
      'GET /api/today': { status: 200, body: emptyDay },
      'GET /api/weight': { status: 200, body: { weights: [] } },
    })
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { name: 'Today' })
    await user.click(screen.getByRole('button', { name: 'Scan' }))
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
  })

  it('onboards: suggests targets, lets me edit them, saves and lands on Today', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': { status: 200, body: { user: { ...me, targets: null } } },
      'POST /api/targets/suggest': {
        status: 200,
        body: {
          kcal: 2040, protein_g: 126, carbs_g: 243.8, fat_g: 62.3,
          kcal_why: 'Because of maintenance.', protein_why: 'Because 1.8 g per kg.',
          carbs_why: 'Because the rest.', fat_why: 'Because 27.5 percent.',
        },
      },
      'PUT /api/profile': { status: 200, body: { ...targets, kcal: 2100 } },
      'GET /api/today': { status: 200, body: emptyDay },
    })
    const user = userEvent.setup()
    render(<App />)

    await user.selectOptions(await screen.findByLabelText('Sex'), 'male')
    await user.type(screen.getByLabelText('Age'), '30')
    await user.type(screen.getByLabelText('Height (cm)'), '175')
    await user.type(screen.getByLabelText('Weight (kg)'), '70,5')
    await user.click(screen.getByRole('button', { name: 'See my targets' }))

    const kcal = await screen.findByLabelText(/Calories per day/)
    expect(kcal).toHaveValue(2040)
    // A weight typed with a decimal comma reaches the server as 70.5.
    const suggest = fetchMock.mock.calls.find(([path]) => path === '/api/targets/suggest')
    expect(JSON.parse(String(suggest?.[1]?.body))).toMatchObject({ weight_kg: 70.5 })
    expect(screen.getByText('Because of maintenance.')).toBeInTheDocument()
    expect(screen.getByText(/guide, not medical advice/)).toBeInTheDocument()

    expect(screen.getByLabelText(/Carbs per day/)).toHaveValue('243.8')
    expect(screen.getByLabelText(/Fat per day/)).toHaveValue('62.3')
    expect(screen.getByText('Because the rest.')).toBeInTheDocument()
    expect(screen.getByText('Because 27.5 percent.')).toBeInTheDocument()

    // The user edits fat with a decimal comma (an Indonesian phone), then
    // calories: the edited fat must stay as typed and save as 70.5.
    const fat = screen.getByLabelText(/Fat per day/)
    await user.clear(fat)
    await user.type(fat, '70,5')
    await user.clear(kcal)
    await user.type(kcal, '2100')
    expect(fat).toHaveValue('70,5')
    expect(screen.getByLabelText(/Carbs per day/)).toHaveValue('243.8')
    await user.click(screen.getByRole('button', { name: 'Save targets' }))

    expect(await screen.findByRole('group', { name: 'Calories' })).toHaveTextContent('of 2100 kcal')
    const save = fetchMock.mock.calls.find(([path]) => path === '/api/profile')
    expect(JSON.parse(String(save?.[1]?.body))).toEqual({
      sex: 'male', age: 30, height_cm: 175, activity: 'light', goal: 'lose_fat',
      target_kcal: 2100, target_protein_g: 126, target_carbs_g: 243.8, target_fat_g: 70.5,
    })
  })

  it('goes back to the login form, with the reason, when the login has ended', async () => {
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: me } },
      'GET /api/today': { status: 401, body: { error: 'unauthorized', message: 'log in first' } },
    })
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your login has ended')
  })

  it('stays logged in and says so when logging out fails', async () => {
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: me } },
      'POST /api/auth/logout': { status: 500, body: { error: 'internal', message: 'something went wrong' } },
    })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Log out' }))
    expect(await screen.findByText(/You are still logged in/)).toHaveAttribute('role', 'alert')
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })

  it('logs in and then logs out', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': { status: 200, body: { user: null } },
      'POST /api/auth/login': { status: 200, body: me },
      'POST /api/auth/logout': { status: 204 },
    })
    const user = userEvent.setup()
    render(<App />)

    await user.type(await screen.findByLabelText('Email'), 'a@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument()

    const login = fetchMock.mock.calls.find(([path]) => path === '/api/auth/login')
    expect(JSON.parse(String(login?.[1]?.body))).toEqual({ email: 'a@example.com', password: 'correct horse' })

    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  it('sends a login without targets to onboarding, not Today', async () => {
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: null } },
      'POST /api/auth/login': { status: 200, body: { ...me, targets: null } },
    })
    const user = userEvent.setup()
    render(<App />)
    await user.type(await screen.findByLabelText('Email'), 'a@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('button', { name: 'See my targets' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Today' })).not.toBeInTheDocument()
  })

  it('shows the server message when sign-up is refused', async () => {
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: null } },
      'POST /api/auth/signup': {
        status: 403,
        body: { error: 'not_invited', message: 'this email is not on the invite list' },
      },
    })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Have an invite? Sign up' }))
    await user.type(screen.getByLabelText('Email'), 'x@example.com')
    await user.type(screen.getByLabelText('Password'), 'long enough pw')
    await user.click(screen.getByRole('button', { name: 'Sign up' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('this email is not on the invite list')
  })

  it('says the server is unreachable when fetch fails', async () => {
    mockApi({})
    render(<App />)
    expect(await screen.findByText('The server is not reachable')).toBeInTheDocument()
  })

  it('adds a meal by hand and shows the totals and the meal by slot', async () => {
    let saved = false
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${path}`
      if (key === 'GET /api/auth/session') return Response.json({ user: me })
      if (key === 'GET /api/today') {
        return Response.json(
          saved
            ? {
                date: '2026-12-19',
                totals: { kcal: 2300, protein_g: 130, carbs_g: 0, fat_g: 0 },
                meals: [{ id: 'x', slot: 'lunch', name: 'Nasi padang', kcal: 2300, protein_g: 130, carbs_g: 0, fat_g: 0, eaten_at: '2026-12-19T08:00:00Z', origins: [] }],
              }
            : emptyDay,
        )
      }
      if (key === 'POST /api/meals') {
        saved = true
        return Response.json({}, { status: 201 })
      }
      throw new TypeError('network')
    })
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Manual' }))
    await user.type(screen.getByLabelText('Meal'), 'Nasi padang')
    await user.selectOptions(screen.getByLabelText('Slot'), 'lunch')
    await user.type(screen.getByLabelText('Energy (kcal)'), '2300')
    await user.type(screen.getByLabelText('Protein (g)'), '130')
    await user.click(screen.getByRole('button', { name: 'Save meal' }))

    const post = fetchMock.mock.calls.find(([path]) => path === '/api/meals')
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ name: 'Nasi padang', slot: 'lunch', kcal: 2300, protein_g: 130 })
    expect(JSON.parse(String(post?.[1]?.body)).id).toMatch(/^[0-9a-f-]{36}$/)

    const card = await screen.findByRole('button', { name: 'Edit Nasi padang' })
    expect(card).toHaveTextContent('Lunch 15:00 • 2300 kcal')
    // Over target stays neutral: the words say "over", there is no alert.
    expect(screen.getByRole('group', { name: 'Calories' })).toHaveTextContent('260 over')
    expect(screen.getByRole('group', { name: 'Protein' })).toHaveTextContent('130/126g')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('opens Edit meal from a Today row; Save returns with new totals, Cancel changes nothing', async () => {
    let name = 'Soto'
    let kcal = 300
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${path}`
      if (key === 'GET /api/auth/session') return Response.json({ user: me })
      if (key === 'GET /api/history') return Response.json({ days: [] })
      if (key === 'GET /api/today') {
        const meal = { ...lunchDay.meals[0], name, kcal }
        return Response.json({ ...lunchDay, totals: { ...lunchDay.totals, kcal }, meals: [meal] })
      }
      if (key === 'PUT /api/meals/a') {
        name = 'Soto ayam'
        kcal = 450
        return Response.json({})
      }
      throw new TypeError('network')
    })
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Edit Soto' }))
    expect(screen.getByLabelText('Meal')).toHaveValue('Soto')
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Edit Soto' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Edit Soto' }))
    const field = screen.getByLabelText('Meal')
    await user.clear(field)
    await user.type(field, 'Soto ayam')
    await user.clear(screen.getByLabelText('Energy (kcal)'))
    await user.type(screen.getByLabelText('Energy (kcal)'), '450')
    await user.click(screen.getByRole('button', { name: 'Save meal' }))

    expect(await screen.findByRole('button', { name: 'Edit Soto ayam' })).toHaveTextContent('450 kcal')
    expect(screen.getByRole('group', { name: 'Calories' })).toHaveTextContent('450')
  })

  it('keeps one meal id when a failed save is retried', async () => {
    const ids: string[] = []
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        const key = `${init?.method ?? 'GET'} ${path}`
        if (key === 'GET /api/auth/session') return Response.json({ user: me })
        if (key === 'GET /api/today') return Response.json(emptyDay)
        if (key === 'POST /api/meals') {
          ids.push(JSON.parse(String(init?.body)).id)
          calls++
          if (calls === 1) throw new TypeError('network')
          return Response.json({}, { status: 201 })
        }
        throw new TypeError('network')
      }),
    )
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Manual' }))
    await user.type(screen.getByLabelText('Meal'), 'Soto')
    await user.type(screen.getByLabelText('Energy (kcal)'), '300')
    await user.type(screen.getByLabelText('Protein (g)'), '12')
    await user.click(screen.getByRole('button', { name: 'Save meal' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The server is not reachable')
    await user.click(screen.getByRole('button', { name: 'Save meal' }))
    await vi.waitFor(() => expect(ids).toHaveLength(2))
    expect(ids[0]).toBe(ids[1])
  })
})
