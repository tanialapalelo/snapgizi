import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { weekOf } from './day'
import { WeekStrip } from './WeekStrip'

const week = weekOf(new Date('2026-12-20T05:00:00Z'), 'Asia/Jakarta') // 14 to 20 December

describe('WeekStrip', () => {
  it('shows seven days Monday to Sunday and marks today', () => {
    render(<WeekStrip week={week} logged={[]} today="2026-12-20" onOpen={() => undefined} />)
    const days = screen.getAllByRole('button')
    expect(days).toHaveLength(7)
    expect(days[0]).toHaveAccessibleName('Monday 14 December')
    expect(screen.getByRole('button', { name: 'Sunday 20 December, today' })).toHaveAttribute('aria-current', 'date')
    expect(screen.getAllByRole('button', { current: 'date' })).toHaveLength(1)
  })

  it('puts a dot under each day with something logged, and no ring', () => {
    const { container } = render(<WeekStrip week={week} logged={['2026-12-15', '2026-12-16']} today="2026-12-20" onOpen={() => undefined} />)
    const [mon, tue, wed] = Array.from(container.querySelectorAll('.week-day'))
    expect(mon?.querySelector('.week-dot')).toBeNull()
    expect(tue?.querySelector('.week-dot')).not.toBeNull()
    expect(wed?.querySelector('.week-dot')).not.toBeNull()
    expect(container.querySelector('svg')).toBeNull()
  })

  it('opens the tapped day', async () => {
    const onOpen = vi.fn()
    const user = userEvent.setup()
    render(<WeekStrip week={week} logged={[]} today="2026-12-20" onOpen={onOpen} />)
    await user.click(screen.getByRole('button', { name: 'Thursday 17 December' }))
    expect(onOpen).toHaveBeenCalledWith('2026-12-17')
  })
})
