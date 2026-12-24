import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DaySummary } from './DaySummary'
import { useCountUp } from './useCountUp'

function Figure({ value }: { value: number }) {
  return <p data-testid="figure">{useCountUp(value)}</p>
}

function mockMotion(reduced: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduced }) as unknown as typeof window.matchMedia
}

describe('useCountUp', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  })
  afterEach(() => {
    vi.useRealTimers()
    // @ts-expect-error restore jsdom, which has no matchMedia
    delete window.matchMedia
  })

  it('counts up from 0 and ends on the real figure', () => {
    mockMotion(false)
    render(<Figure value={1240} />)
    expect(screen.getByTestId('figure')).toHaveTextContent('0')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    const mid = Number(screen.getByTestId('figure').textContent)
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(1240)
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.getByTestId('figure')).toHaveTextContent('1240')
  })

  it('shows the final value at once with reduced motion', () => {
    mockMotion(true)
    render(<Figure value={1240} />)
    expect(screen.getByTestId('figure')).toHaveTextContent('1240')
  })

  it('shows the kcal figure in the day summary, ending on the real number', () => {
    mockMotion(false)
    render(<DaySummary totals={{ kcal: 860, protein_g: 0, carbs_g: 0, fat_g: 0 }} targets={{ kcal: 2040, protein_g: 100, carbs_g: 200, fat_g: 60 }} />)
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(screen.getByRole('group', { name: 'Calories' })).toHaveTextContent(/^1180\s*kcal left\s*860 eaten of 2040$/)
  })
})
