import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'

function mockFetch(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  )
}

describe('App', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('says the server is up when /api/health is ok', async () => {
    mockFetch(200, { status: 'ok', database: 'up' })
    render(<App />)
    expect(await screen.findByText('Server is up.')).toBeInTheDocument()
  })

  it('says the database is down on a 503', async () => {
    mockFetch(503, { status: 'degraded', database: 'down' })
    render(<App />)
    expect(await screen.findByText('Server is up, database is down.')).toBeInTheDocument()
  })

  it('says the server is unreachable when fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('network'))))
    render(<App />)
    expect(await screen.findByText('The server is not reachable.')).toBeInTheDocument()
  })
})
