import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Nav } from './Nav'

describe('Nav', () => {
  it('renders the five places and marks the current one', () => {
    render(<Nav current="history" onGo={() => undefined} />)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const names = Array.from(nav.querySelectorAll('button')).map((b) => b.textContent)
    expect(names).toEqual(['Today', 'History', 'Scan', 'Manual', 'Settings'])
    expect(screen.getByRole('button', { name: 'History' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Today' })).not.toHaveAttribute('aria-current')
  })

  it('goes to a place by keyboard', async () => {
    const onGo = vi.fn()
    const user = userEvent.setup()
    render(<Nav current="today" onGo={onGo} />)
    await user.tab()
    await user.keyboard('{Enter}')
    expect(onGo).toHaveBeenCalledWith('today')
    await user.tab()
    await user.keyboard(' ')
    expect(onGo).toHaveBeenCalledWith('history')
  })
})
