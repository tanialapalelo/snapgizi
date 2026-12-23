import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Workouts } from './Workouts'
import { kcalBurned, parseMinutes } from './workoutMath'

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

const swim = { id: 'w1', name: 'Swimming', minutes: 30, kcal: 210, done_at: '2026-12-19T01:00:00Z', video_id: null, hand_typed: false }
const estimate = { name: 'Swimming', met_tenths: 60, video_id: null, had_note: true, minutes: 30, minutes_from_link: false, weight_needed: false, weight_tenths: 700, kcal: 210 }

function setup(props: Partial<Parameters<typeof Workouts>[0]> = {}) {
  const onChanged = vi.fn()
  const onBusy = vi.fn()
  render(<Workouts workouts={[]} totalKcal={0} canAdd onChanged={onChanged} onBusy={onBusy} {...props} />)
  return { user: userEvent.setup(), onChanged, onBusy }
}

function bodyOf(fetchMock: ReturnType<typeof mockApi>, call: string): unknown {
  const hit = fetchMock.mock.calls.find(([path, init]) => `${init?.method ?? 'GET'} ${path}` === call)
  return JSON.parse(String(hit?.[1]?.body))
}

describe('kcalBurned', () => {
  it('is the server formula: MET x kg x minutes / 60, to the nearest 10', () => {
    expect(kcalBurned(60, 700, 30)).toBe(210)
    expect(kcalBurned(60, 700, 31)).toBe(220)
    expect(parseMinutes('30')).toBe(30)
    expect(parseMinutes('0')).toBeNull()
    expect(parseMinutes('601')).toBeNull()
    expect(parseMinutes('1.5')).toBeNull()
  })
})

describe('Workouts', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows only "+ Add workout" on a day without workouts', () => {
    setup()
    expect(screen.getByRole('button', { name: '+ Add workout' })).toBeInTheDocument()
    expect(screen.queryByText(/burned/)).not.toBeInTheDocument()
  })

  it('lists workouts with the total as "about N kcal burned"', () => {
    setup({ workouts: [swim], totalKcal: 210 })
    expect(screen.getByText('about 210 kcal burned')).toBeInTheDocument()
    expect(screen.getByText('Swimming · 30 min')).toBeInTheDocument()
    expect(screen.getByText('about 210 kcal')).toBeInTheDocument()
  })

  it('estimates, follows edited minutes without a new AI call, and saves', async () => {
    const fetchMock = mockApi({
      'POST /api/workouts/estimate': { status: 200, body: estimate },
      'POST /api/workouts': { status: 201, body: swim },
    })
    const { user, onChanged } = setup()
    await user.click(screen.getByRole('button', { name: '+ Add workout' }))
    expect(screen.getByText(/up to 200 characters/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Workout'), 'swimming')
    await user.type(screen.getByLabelText(/^Minutes/), '30')
    await user.click(screen.getByRole('button', { name: 'Estimate calories with AI' }))
    expect(await screen.findByText('about 210 kcal')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Minutes'))
    await user.type(screen.getByLabelText('Minutes'), '60')
    expect(screen.getByText('about 420 kcal')).toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([p]) => p === '/api/workouts/estimate')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Save workout' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(bodyOf(fetchMock, 'POST /api/workouts')).toMatchObject({ name: 'Swimming', minutes: 60, met_tenths: 60, had_note: true })
  })

  it('labels minutes taken from a link, and drops the label once edited', async () => {
    mockApi({ 'POST /api/workouts/estimate': { status: 200, body: { ...estimate, video_id: 'wKMy9FEpOhw', had_note: false, minutes: 12, minutes_from_link: true, kcal: 80 } } })
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: '+ Add workout' }))
    await user.type(screen.getByLabelText('Workout'), 'https://youtu.be/wKMy9FEpOhw?t=720')
    await user.click(screen.getByRole('button', { name: 'Estimate calories with AI' }))
    expect(await screen.findByText('from your link')).toBeInTheDocument()
    expect(screen.getByLabelText('Minutes')).toHaveValue('12')
    await userEvent.type(screen.getByLabelText('Minutes'), '5')
    expect(screen.queryByText('from your link')).not.toBeInTheDocument()
  })

  it('asks for weight in place when none is logged, then shows the estimate', async () => {
    mockApi({
      'POST /api/workouts/estimate': { status: 200, body: { ...estimate, weight_needed: true, weight_tenths: null, kcal: null } },
      'PUT /api/weight': { status: 200, body: { date: '2026-12-19', weight_kg: 70 } },
    })
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: '+ Add workout' }))
    await user.type(screen.getByLabelText('Workout'), 'swimming')
    await user.type(screen.getByLabelText(/^Minutes/), '30')
    await user.click(screen.getByRole('button', { name: 'Estimate calories with AI' }))
    await user.type(await screen.findByLabelText(/Weight today/), '70')
    expect(screen.getByRole('button', { name: 'Save workout' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Save weight' }))
    expect(await screen.findByText('about 210 kcal')).toBeInTheDocument()
  })

  it('lets you type name, minutes and kcal when the estimate fails', async () => {
    const fetchMock = mockApi({
      'POST /api/workouts/estimate': { status: 502, body: { error: 'estimate_failed', message: 'The workout could not be estimated. Type it in by hand.' } },
      'POST /api/workouts': { status: 201, body: swim },
    })
    const { user, onChanged } = setup()
    await user.click(screen.getByRole('button', { name: '+ Add workout' }))
    await user.type(screen.getByLabelText('Workout'), 'swimming')
    await user.type(screen.getByLabelText(/^Minutes/), '30')
    await user.click(screen.getByRole('button', { name: 'Estimate calories with AI' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Type it in by hand')
    await user.type(screen.getByLabelText('Workout'), 'Swimming')
    expect(screen.getByLabelText('Minutes')).toHaveValue('30') // what was typed carries over
    await user.type(screen.getByLabelText(/Energy burned/), '200')
    await user.click(screen.getByRole('button', { name: 'Save workout' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(bodyOf(fetchMock, 'POST /api/workouts')).toMatchObject({ name: 'Swimming', minutes: 30, kcal: 200 })
  })

  it('asks before deleting, hides the nav while it is open, and deletes on yes', async () => {
    const fetchMock = mockApi({ 'DELETE /api/workouts/w1': { status: 204 } })
    const { user, onChanged, onBusy } = setup({ workouts: [swim], totalKcal: 210 })
    await user.click(screen.getByRole('button', { name: /Swimming · 30 min/ }))
    expect(onBusy).toHaveBeenLastCalledWith(true)
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))
    expect(screen.getByRole('alertdialog', { name: 'Delete Swimming?' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(fetchMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete workout' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
  })

  it('edits name and minutes of a saved workout', async () => {
    const fetchMock = mockApi({ 'PUT /api/workouts/w1': { status: 200, body: { ...swim, minutes: 45, kcal: 320 } } })
    const { user, onChanged } = setup({ workouts: [swim], totalKcal: 210 })
    await user.click(screen.getByRole('button', { name: /Swimming · 30 min/ }))
    expect(screen.queryByLabelText(/Energy burned/)).not.toBeInTheDocument() // kcal follow the minutes
    await user.clear(screen.getByLabelText('Minutes'))
    await user.type(screen.getByLabelText('Minutes'), '45')
    await user.click(screen.getByRole('button', { name: 'Save workout' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(bodyOf(fetchMock, 'PUT /api/workouts/w1')).toEqual({ name: 'Swimming', minutes: 45 })
  })

  async function openAdd() {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: '+ Add workout' }))
    return user
  }

  it('sends Workout and Details as one text, and only Workout when Details is empty', async () => {
    const fetchMock = mockApi({ 'POST /api/workouts/estimate': { status: 200, body: estimate } })
    const user = await openAdd()
    await user.type(screen.getByLabelText('Workout'), 'swimming')
    await user.type(screen.getByLabelText(/^Minutes/), '30')
    await user.click(screen.getByRole('button', { name: 'Estimate calories with AI' }))
    await screen.findByText('about 210 kcal')
    expect(bodyOf(fetchMock, 'POST /api/workouts/estimate')).toMatchObject({ text: 'swimming' })
  })

  it('keeps a link intact and puts Details after it', async () => {
    const fetchMock = mockApi({ 'POST /api/workouts/estimate': { status: 200, body: estimate } })
    const user = await openAdd()
    await user.type(screen.getByLabelText('Workout'), 'https://youtu.be/wKMy9FEpOhw')
    await user.type(screen.getByLabelText(/^Details/), 'low impact')
    await user.click(screen.getByRole('button', { name: 'Estimate calories with AI' }))
    await screen.findByText('about 210 kcal')
    expect(bodyOf(fetchMock, 'POST /api/workouts/estimate')).toMatchObject({ text: 'https://youtu.be/wKMy9FEpOhw low impact' })
  })

  it('refuses more than 200 characters together and says the limit', async () => {
    const fetchMock = mockApi({})
    const user = await openAdd()
    await user.click(screen.getByLabelText('Workout'))
    await user.paste('a'.repeat(150))
    await user.click(screen.getByLabelText(/^Details/))
    await user.paste('b'.repeat(60))
    expect(screen.getByText(/up to 200 characters/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Estimate calories with AI' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('up to 200 characters')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('goes back to the AI step from the hand form, keeping what was typed', async () => {
    const user = await openAdd()
    await user.type(screen.getByLabelText('Workout'), 'swimming')
    await user.type(screen.getByLabelText(/^Details/), 'easy pace')
    await user.type(screen.getByLabelText(/^Minutes/), '30')
    await user.click(screen.getByRole('button', { name: 'Type kcal myself' }))
    await user.click(screen.getByRole('button', { name: 'Use AI instead' }))
    expect(screen.getByLabelText('Workout')).toHaveValue('swimming')
    expect(screen.getByLabelText(/^Details/)).toHaveValue('easy pace')
    expect(screen.getByLabelText(/^Minutes/)).toHaveValue('30')
  })

  it('goes back to the AI step after a failed estimate', async () => {
    mockApi({ 'POST /api/workouts/estimate': { status: 502, body: { error: 'estimate_failed', message: 'The workout could not be estimated. Type it in by hand.' } } })
    const user = await openAdd()
    await user.type(screen.getByLabelText('Workout'), 'swimming')
    await user.type(screen.getByLabelText(/^Minutes/), '30')
    await user.click(screen.getByRole('button', { name: 'Estimate calories with AI' }))
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'Use AI instead' }))
    expect(screen.getByLabelText('Workout')).toHaveValue('swimming')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Estimate calories with AI' })).toBeInTheDocument()
  })
})
