import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DaySummary } from './DaySummary'

const targets = { kcal: 2000, protein_g: 100, carbs_g: 250, fat_g: 60 }

const fill = (box: HTMLElement, macro: string) => box.querySelector(`[data-macro="${macro}"] .ring-fill`)?.getAttribute('stroke-dasharray')

describe('DaySummary', () => {
  it('shows kcal left, eaten and the target in the ring, and each third against its own target', () => {
    render(<DaySummary totals={{ kcal: 1120, protein_g: 54, carbs_g: 100, fat_g: 15 }} targets={targets} />)
    const calories = screen.getByRole('group', { name: 'Calories' })
    expect(calories).toHaveTextContent(/^880 left\s*1120\s*of 2000 kcal$/)
    expect(fill(calories, 'carbs')).toBe('40 200')
    expect(fill(calories, 'protein')).toBe('54 200')
    expect(fill(calories, 'fat')).toBe('25 200')
  })

  it('shows the same three as meters, lit up to the share eaten', () => {
    render(<DaySummary totals={{ kcal: 1120, protein_g: 54.4, carbs_g: 100, fat_g: 15 }} targets={targets} />)
    expect(screen.getByRole('group', { name: 'Protein' })).toHaveTextContent('54/100gProtein')
    expect(screen.getByRole('group', { name: 'Carbs' })).toHaveTextContent('100/250gCarbs')
    expect(screen.getByRole('group', { name: 'Fat' })).toHaveTextContent('15/60gFat')
    expect(screen.getByRole('group', { name: 'Carbs' }).querySelector('.meter span')).toHaveStyle({ clipPath: 'inset(60% 0 0 0)' })
  })

  it('past the target keeps the part full and says over, never an alert', () => {
    render(<DaySummary totals={{ kcal: 2300, protein_g: 130, carbs_g: 0, fat_g: 0 }} targets={targets} />)
    const calories = screen.getByRole('group', { name: 'Calories' })
    expect(calories).toHaveTextContent('300 over')
    expect(calories).not.toHaveTextContent('left')
    expect(fill(calories, 'protein')).toBe('100 200')
    expect(screen.getByRole('group', { name: 'Protein' })).toHaveTextContent('130/100g')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('draws no fill for nothing eaten', () => {
    render(<DaySummary totals={{ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }} targets={targets} />)
    expect(screen.getByRole('group', { name: 'Calories' }).querySelector('.ring-fill')).toBeNull()
  })
})
