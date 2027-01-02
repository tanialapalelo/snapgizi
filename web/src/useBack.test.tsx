import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useBack } from './useBack'

function Screens() {
  const [open, setOpen] = useState<string[]>([])
  const close = (name: string) => setOpen((o) => o.filter((n) => n !== name))
  useBack(open.includes('day'), () => close('day'))
  useBack(open.includes('form'), () => close('form'))
  useBack(open.includes('other'), () => close('other'))
  return (
    <>
      <p>open: {open.join(' ')}</p>
      <button onClick={() => setOpen(['day'])}>day</button>
      <button onClick={() => setOpen(['day', 'form'])}>form</button>
      <button onClick={() => setOpen(['other'])}>swap</button>
      <button onClick={() => setOpen([])}>none</button>
    </>
  )
}

const rest = () => act(() => new Promise((r) => setTimeout(r, 60)))
const back = async () => {
  window.history.back()
  await rest()
}
const depth = () => (window.history.state as { depth?: number } | null)?.depth ?? 0

describe('useBack', () => {
  it('starts at the bottom after a reload with something open, without stepping back', async () => {
    window.history.pushState({ depth: 1 }, '')
    const go = vi.spyOn(window.history, 'go')
    vi.resetModules()
    await import('./useBack')
    await rest()
    expect(depth()).toBe(0)
    expect(go).not.toHaveBeenCalled()
    go.mockRestore()
  })

  it('closes the newest layer first, then the one under it', async () => {
    const user = userEvent.setup()
    render(<Screens />)
    await user.click(screen.getByRole('button', { name: 'day' }))
    await rest()
    await user.click(screen.getByRole('button', { name: 'form' }))
    await rest()
    expect(depth()).toBe(2)
    await back()
    expect(screen.getByText('open: day')).toBeInTheDocument()
    await back()
    expect(screen.getByText('open:')).toBeInTheDocument()
    expect(depth()).toBe(0)
  })

  it('leaves no entry behind when a layer is closed on screen or swapped for another', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<Screens />)
    await user.click(screen.getByRole('button', { name: 'form' }))
    await rest()
    await user.click(screen.getByRole('button', { name: 'swap' }))
    await rest()
    expect(depth()).toBe(1)
    await back()
    expect(screen.getByText('open:')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'day' }))
    await user.click(screen.getByRole('button', { name: 'none' }))
    await rest()
    expect(depth()).toBe(0)
    unmount()
  })
})
