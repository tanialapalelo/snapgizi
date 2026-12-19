import { render, screen } from '@testing-library/react'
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

const me = { email: 'a@example.com', timezone: 'Asia/Jakarta' }

describe('App', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the login form without a session', async () => {
    mockApi({ 'GET /api/me': { status: 401, body: { error: 'unauthorized', message: 'log in first' } } })
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  it('shows the empty Today page with a session', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: me } })
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(screen.getByText('a@example.com')).toBeInTheDocument()
  })

  it('logs in and then logs out', async () => {
    const fetchMock = mockApi({
      'GET /api/me': { status: 401, body: { error: 'unauthorized', message: 'log in first' } },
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

  it('shows the server message when sign-up is refused', async () => {
    mockApi({
      'GET /api/me': { status: 401, body: { error: 'unauthorized', message: 'log in first' } },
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
    expect(await screen.findByText('The server is not reachable.')).toBeInTheDocument()
  })
})
