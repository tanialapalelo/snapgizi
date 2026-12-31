import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'

type Reply = { status: number; body?: unknown }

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
const me = { email: 'a@example.com', timezone: 'Asia/Jakarta', targets }
const base = {
  'GET /api/auth/session': { status: 200, body: { user: me } },
  'GET /api/today': { status: 200, body: emptyDay },
  'GET /api/weight': { status: 200, body: { date: '2026-12-19', weight_kg: null } },
}

function sentBody(fetchMock: ReturnType<typeof mockApi>, method: string, path: string): unknown {
  const call = fetchMock.mock.calls.find(([p, init]) => p === path && init?.method === method)
  return JSON.parse(String(call?.[1]?.body))
}

describe('weight chip', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('logs today with one field and shows the saved weight', async () => {
    const fetchMock = mockApi({ ...base, 'PUT /api/weight': { status: 200, body: { date: '2026-12-19', weight_kg: 70.5 } } })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Log weight' }))
    // A decimal comma, as typed on an Indonesian phone, reaches the server as 70.5.
    await user.type(screen.getByLabelText('Weight today (kg)'), '70,5')
    await user.click(screen.getByRole('button', { name: 'Save weight' }))

    expect(await screen.findByRole('button', { name: 'Weight 70.5 kg' })).toBeInTheDocument()
    expect(sentBody(fetchMock, 'PUT', '/api/weight')).toEqual({ weight_kg: 70.5 })
  })

  it('shows the weight already logged today and lets me change it', async () => {
    mockApi({ ...base, 'GET /api/weight': { status: 200, body: { date: '2026-12-19', weight_kg: 70.5 } } })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Weight 70.5 kg' }))
    expect(screen.getByLabelText('Weight today (kg)')).toHaveValue('70.5')
  })
})

describe('Settings', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('saves edited targets', async () => {
    const fetchMock = mockApi({ ...base, 'PUT /api/targets': { status: 200, body: { ...targets, kcal: 1900 } } })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))

    const kcal = screen.getByLabelText(/Calories per day/)
    await user.clear(kcal)
    await user.type(kcal, '1900')
    await user.click(screen.getByRole('button', { name: 'Save targets' }))

    expect(await screen.findByText('Targets saved')).toBeInTheDocument()
    expect(sentBody(fetchMock, 'PUT', '/api/targets')).toEqual({ kcal: 1900, protein_g: 126, carbs_g: 243.8, fat_g: 62.3 })
  })

  it('changes the timezone', async () => {
    const fetchMock = mockApi({ ...base, 'PUT /api/timezone': { status: 200, body: {} } })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))

    await user.selectOptions(screen.getByLabelText(/start and end in this timezone/), 'America/Los_Angeles')
    await user.click(screen.getByRole('button', { name: 'Save timezone' }))

    expect(await screen.findByText('Timezone saved')).toBeInTheDocument()
    expect(sentBody(fetchMock, 'PUT', '/api/timezone')).toEqual({ timezone: 'America/Los_Angeles' })
  })

  it('re-runs the suggestion from the onboarding form', async () => {
    mockApi(base)
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Suggest targets again' }))
    expect(await screen.findByRole('button', { name: 'See my targets' })).toBeInTheDocument()
  })

  it('stays logged in and says so when logging out fails', async () => {
    mockApi({ ...base, 'POST /api/auth/logout': { status: 500, body: { error: 'internal', message: 'something went wrong' } } })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You are still logged in')
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
  })

  it('logs out', async () => {
    mockApi({ ...base, 'POST /api/auth/logout': { status: 204 } })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })
})
