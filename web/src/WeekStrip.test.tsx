import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { weekOf } from './day'
import { WeekStrip } from './WeekStrip'

const week = weekOf(new Date('2026-12-20T05:00:00Z'), 'Asia/Jakarta') // 14 to 20 December

describe('WeekStrip', () => {
  it('shows seven days Monday to Sunday and marks today', () => {
    render(<WeekStrip week={week} past={[]} today="2026-12-20" eaten={0} target={2000} onOpen={() => undefined} />)
    const days = screen.getAllByRole('button')
    expect(days).toHaveLength(7)
    expect(days[0]).toHaveAccessibleName('Monday 14 December')
    expect(screen.getByRole('button', { name: 'Sunday 20 December, today' })).toHaveAttribute('aria-current', 'date')
    expect(screen.getAllByRole('button', { current: 'date' })).toHaveLength(1)
  })

  it('fills each day with something logged, with an arc for its kcal against the target', () => {
    const totals = (kcal: number) => ({ kcal, protein_g: 0, carbs_g: 0, fat_g: 0 })
    const past = [
      { date: '2026-12-15', meals: 1, totals: totals(500) },
      { date: '2026-12-16', meals: 3, totals: totals(2600) }, // over the target: the arc is just full
      { date: '2026-12-17', meals: 0, totals: totals(0) }, // workouts only: filled, no arc
      { date: '2026-12-20', meals: 1, totals: totals(100) }, // older than what Today knows
    ]
    render(<WeekStrip week={week} past={past} today="2026-12-20" eaten={1000} target={2000} onOpen={() => undefined} />)
    const days = screen.getAllByRole('button')
    const arcs = days.map((d) => d.querySelector('circle + circle')?.getAttribute('stroke-dasharray'))
    expect(arcs).toEqual([undefined, '25 100', '100 100', undefined, undefined, undefined, '50 100'])
    expect(days.map((d) => d.dataset.state)).toEqual(['empty', 'logged', 'logged', 'logged', 'empty', 'empty', 'today'])
  })

  it('opens the tapped day', async () => {
    const onOpen = vi.fn()
    const user = userEvent.setup()
    render(<WeekStrip week={week} past={[]} today="2026-12-20" eaten={0} target={2000} onOpen={onOpen} />)
    await user.click(screen.getByRole('button', { name: 'Thursday 17 December' }))
    expect(onOpen).toHaveBeenCalledWith('2026-12-17')
  })
})
