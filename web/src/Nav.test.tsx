import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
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

  describe('by width', () => {
    const original = window.matchMedia
    const width = (wide: boolean) => {
      window.matchMedia = ((query: string) => ({
        matches: wide && query.includes('960px'),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })) as unknown as typeof window.matchMedia
    }
    afterEach(() => {
      window.matchMedia = original
    })

    it('on phones puts Scan in the middle of the bar and has no Scan a meal button', () => {
      width(false)
      render(<Nav current="today" onGo={() => undefined} />)
      const nav = screen.getByRole('navigation', { name: 'Main' })
      const buttons = Array.from(nav.querySelectorAll('button'))
      expect(buttons[2]).toHaveTextContent('Scan')
      expect(buttons[2]).toHaveClass('nav-scan')
      expect(screen.queryByRole('button', { name: 'Scan a meal' })).not.toBeInTheDocument()
    })

    it('from 960px has a labelled side bar without Scan and a Scan a meal button', async () => {
      width(true)
      const onGo = vi.fn()
      const user = userEvent.setup()
      render(<Nav current="today" onGo={onGo} />)
      const nav = screen.getByRole('navigation', { name: 'Main' })
      const names = Array.from(nav.querySelectorAll('button')).map((b) => b.textContent)
      expect(names).toEqual(['Today', 'History', 'Manual', 'Settings'])
      await user.click(screen.getByRole('button', { name: 'Scan a meal' }))
      expect(onGo).toHaveBeenCalledWith('scan')
    })
  })
})
