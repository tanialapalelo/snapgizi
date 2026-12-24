import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DaySummary } from './DaySummary'

const targets = { kcal: 2000, protein_g: 100, carbs_g: 250, fat_g: 60 }

describe('DaySummary', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ weight_kg: null })))
  })

  it('shows kcal left as a number and a bar, with no ring', () => {
    const { container } = render(<DaySummary totals={{ kcal: 1120, protein_g: 54, carbs_g: 100, fat_g: 20 }} targets={targets} />)
    const calories = screen.getByRole('group', { name: 'Calories' })
    expect(calories).toHaveTextContent('880 kcal left')
    expect(calories).toHaveTextContent('1120 eaten of 2000')
    expect(container.querySelector('.bar-hero span')).toHaveStyle({ width: '56%' })
    expect(container.querySelector('svg')).toBeNull()
    expect(container.querySelector('[class*="ring"]')).toBeNull()
  })

  it('past the target keeps the bar full and says over, never an alert', () => {
    const { container } = render(<DaySummary totals={{ kcal: 2300, protein_g: 130, carbs_g: 0, fat_g: 0 }} targets={targets} />)
    expect(screen.getByRole('group', { name: 'Calories' })).toHaveTextContent('300 kcal over')
    expect(container.querySelector('.bar-hero span')).toHaveStyle({ width: '100%' })
    expect(screen.getByRole('group', { name: 'Protein' })).toHaveTextContent('130 / 100 g')
    expect(screen.getByRole('group', { name: 'Protein' })).toHaveTextContent('30 g over')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('has three macro columns and the weight row', () => {
    render(<DaySummary totals={{ kcal: 0, protein_g: 54, carbs_g: 0, fat_g: 0 }} targets={targets} />)
    expect(screen.getByRole('group', { name: 'Protein' })).toHaveTextContent('54 / 100 g46 g left')
    expect(screen.getByRole('group', { name: 'Carbs' })).toHaveTextContent('0 / 250 g250 g left')
    expect(screen.getByRole('group', { name: 'Fat' })).toHaveTextContent('0 / 60 g60 g left')
    const panel = screen.getByRole('region', { name: 'Day summary' })
    expect(within(panel).getByText('Weight today')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Log weight' })).toBeInTheDocument()
  })
})
