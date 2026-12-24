import { render, screen, waitFor, within } from '@testing-library/react'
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
    expect(screen.getByRole('group', { name: 'Calories' })).toHaveTextContent(/^2040\s*kcal left\s*0 eaten of 2040$/)
    expect(screen.getByRole('group', { name: 'Protein' })).toHaveTextContent('0 / 126 g126 g left')
    expect(screen.getByRole('group', { name: 'Carbs' })).toHaveTextContent('0 / 243.8 g243.8 g left')
    expect(screen.getByRole('group', { name: 'Fat' })).toHaveTextContent('0 / 62.3 g62.3 g left')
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
    expect(screen.getByRole('group', { name: 'Calories' })).toHaveTextContent(/^2040\s*kcal left/)

    await user.click(screen.getByRole('button', { name: 'History' }))
    await screen.findByRole('heading', { name: 'History' })
    await user.click(screen.getByRole('button', { name: 'Today' }))

    expect(await screen.findByRole('group', { name: 'Calories' })).toHaveTextContent(/^1740\s*kcal left\s*300 eaten of 2040/)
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
    expect(screen.queryByText('+ Add')).not.toBeInTheDocument()

    answer(Response.json(lunchDay))
    expect(await screen.findByText('Soto')).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Loading meals' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Dinner/ })).toHaveTextContent('+ Add')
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
    await screen.findByRole('button', { name: /Breakfast/ })
    expect(screen.queryByText(/meals? today/)).not.toBeInTheDocument()
    for (const name of ['Breakfast', 'Lunch', 'Dinner', 'Snack']) {
      expect(screen.getByRole('button', { name: new RegExp(name) })).toBeInTheDocument()
    }
    await user.click(screen.getByRole('button', { name: /Dinner/ }))
    expect(screen.getByLabelText('Slot')).toHaveValue('dinner')
  })

  it('opens Add meal on the slot from a filled slot\'s plus button', async () => {
    mockApi({ 'GET /api/auth/session': { status: 200, body: { user: me } }, 'GET /api/today': { status: 200, body: lunchDay } })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Add to Lunch' }))
    expect(screen.getByLabelText('Slot')).toHaveValue('lunch')
  })

  it('keeps Log weight and Add workout on Today, and shows no ring', async () => {
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: me } },
      'GET /api/today': { status: 200, body: emptyDay },
      'GET /api/weight': { status: 200, body: { weight_kg: null } },
    })
    const user = userEvent.setup()
    const { container } = render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Log weight' }))
    expect(screen.getByLabelText('Weight today (kg)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: '+ Add workout' }))
    expect(screen.getByLabelText('Workout')).toBeInTheDocument()
    expect(container.querySelector('svg[class*="ring"], .ring, .day-ring')).toBeNull()
  })

  it('shows each meal under its slot with the slot kcal, and no meal count pill or Meals heading', async () => {
    const meal = (id: string, slot: string, kcal: number) => ({ id, slot, name: id, kcal, protein_g: 1, carbs_g: 1, fat_g: 1, eaten_at: '2026-12-19T05:00:00Z', has_thumbnail: false, origins: [], items: [] })
    const day = { date: '2026-12-19', totals: { kcal: 900, protein_g: 3, carbs_g: 3, fat_g: 3 }, meals: [meal('a', 'breakfast', 300), meal('b', 'lunch', 400), meal('c', 'lunch', 200)] }
    mockApi({ 'GET /api/auth/session': { status: 200, body: { user: me } }, 'GET /api/today': { status: 200, body: day } })
    render(<App />)
    await screen.findByRole('region', { name: 'Breakfast' })
    expect(screen.queryByText(/meals today/)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Meals' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Add manually' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Breakfast' })).toHaveTextContent('300 kcal')
    expect(screen.getByRole('region', { name: 'Lunch' })).toHaveTextContent('600 kcal')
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

    expect(await screen.findByRole('group', { name: 'Calories' })).toHaveTextContent('eaten of 2100')
    const save = fetchMock.mock.calls.find(([path]) => path === '/api/profile')
    expect(JSON.parse(String(save?.[1]?.body))).toEqual({
      sex: 'male', age: 30, height_cm: 175, activity: 'light', goal: 'lose_fat',
      target_kcal: 2100, target_protein_g: 126, target_carbs_g: 243.8, target_fat_g: 70.5,
    })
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

    const lunch = await screen.findByRole('region', { name: 'Lunch' })
    expect(lunch).toHaveTextContent('Nasi padang')
    // Over target stays neutral: the words say "over", there is no alert.
    expect(screen.getByRole('group', { name: 'Calories' })).toHaveTextContent('260 kcal over')
    expect(screen.getByRole('group', { name: 'Protein' })).toHaveTextContent('130 / 126 g4 g over')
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
